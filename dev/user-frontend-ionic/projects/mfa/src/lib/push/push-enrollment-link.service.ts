/*
 * Copyright ou © ou Copr. Université de Lorraine, (2022)
 *
 * Direction du Numérique de l'Université de Lorraine - SIED
 *  (dn-mobile-dev@univ-lorraine.fr)
 * JNESIS (contact@jnesis.com)
 *
 * Ce logiciel est un programme informatique servant à rendre accessible
 * sur mobile divers services universitaires aux étudiants et aux personnels
 * de l'université.
 *
 * Ce logiciel est régi par la licence CeCILL 2.1, soumise au droit français
 * et respectant les principes de diffusion des logiciels libres. Vous pouvez
 * utiliser, modifier et/ou redistribuer ce programme sous les conditions
 * de la licence CeCILL telle que diffusée par le CEA, le CNRS et INRIA
 * sur le site "http://cecill.info".
 *
 * En contrepartie de l'accessibilité au code source et des droits de copie,
 * de modification et de redistribution accordés par cette licence, il n'est
 * offert aux utilisateurs qu'une garantie limitée. Pour les mêmes raisons,
 * seule une responsabilité restreinte pèse sur l'auteur du programme, le
 * titulaire des droits patrimoniaux et les concédants successifs.
 *
 * À cet égard, l'attention de l'utilisateur est attirée sur les risques
 * associés au chargement, à l'utilisation, à la modification et/ou au
 * développement et à la reproduction du logiciel par l'utilisateur étant
 * donné sa spécificité de logiciel libre, qui peut le rendre complexe à
 * manipuler et qui le réserve donc à des développeurs et des professionnels
 * avertis possédant des connaissances informatiques approfondies. Les
 * utilisateurs sont donc invités à charger et à tester l'adéquation du
 * logiciel à leurs besoins dans des conditions permettant d'assurer la
 * sécurité de leurs systèmes et/ou de leurs données et, plus généralement,
 * à l'utiliser et à l'exploiter dans les mêmes conditions de sécurité.
 *
 * Le fait que vous puissiez accéder à cet en-tête signifie que vous avez
 * pris connaissance de la licence CeCILL 2.1, et que vous en avez accepté les
 * termes.
 */

import { inject, Injectable, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { MultiTenantService } from '@multi/shared';
import { linkFingerprint, redirectToMfa } from '../mfa-link.utils';
import { PushAccount } from './push.repository';
import { PushActivation, PushService } from './push.service';

/**
 * Clé de déduplication des liens déjà consommés. On ne stocke qu'une empreinte
 * du lien (jamais le lien lui-même, qui contient le secret).
 */
const HANDLED_ENROLLMENT_KEY = 'mfa-push-handled-enrollment';

/** URL du lien si c'est un lien d'enrôlement push (`…://mfa/push`), null sinon. */
function getPushLinkUrl(uri: string): URL | null {
  const url = URL.parse(uri);
  return url && url.hostname === 'mfa' && url.pathname === '/push' ? url : null;
}

/**
 * Capture les liens d'enrôlement PUSH ouverts depuis l'extérieur de
 * l'application et les expose à l'écran MFA.
 *
 * N'importe quelle page web peut ouvrir ce lien : l'enrôlement n'a lieu
 * qu'après confirmation de l'utilisateur.
 */
@Injectable({
  providedIn: 'root',
})
export class PushEnrollmentLinkService {
  private readonly zone = inject(NgZone);
  private readonly router = inject(Router);
  private readonly pushService = inject(PushService);
  private readonly multiTenantService = inject(MultiTenantService);

  private readonly pendingEnrollmentSubject = new BehaviorSubject<PushActivation | null>(null);
  private pendingFingerprint: string | null = null;

  /**
   * Enrôlement PUSH reçu par lien et non encore confirmé par l'utilisateur.
   * Émet `null` tant qu'aucun lien valide n'a été ouvert.
   */
  public readonly pendingEnrollment$: Observable<PushActivation | null> =
    this.pendingEnrollmentSubject.asObservable();

  /**
   * Enregistre un enrôlement dans le stockage sécurisé, mémorise l'empreinte du
   * lien (pour ne pas le rejouer au prochain démarrage) et vide l'enrôlement
   * en attente une fois l'écriture réussie.
   */
  public enroll(activation: PushActivation): Observable<PushAccount> {
    return this.pushService.enroll(activation.uid, activation.activationCode).pipe(
      tap(() => {
        if (this.pendingFingerprint) {
          localStorage.setItem(HANDLED_ENROLLMENT_KEY, this.pendingFingerprint);
        }
        this.discard();
      }),
    );
  }

  /** Abandonne l'enrôlement en attente (lien refusé par l'utilisateur). */
  public discard(): void {
    this.pendingFingerprint = null;
    this.pendingEnrollmentSubject.next(null);
  }

  /**
   * Oublie l'empreinte du dernier lien consommé, pour autoriser un nouvel
   * enrôlement avec le même lien après suppression du facteur.
   */
  public forgetLastEnrollment(): void {
    localStorage.removeItem(HANDLED_ENROLLMENT_KEY);
  }

  /**
   * Lit un lien `<MFA_URL_SCHEME>://mfa/push?uid=&code=&host=`.
   * Les contrôles sont ceux du QR code : `host` doit désigner l'esup-otp-api du tenant
   * et le code ne contenir que des chiffres. Renvoie null sinon.
   */
  private parsePushUri(uri: string): PushActivation | null {
    const url = getPushLinkUrl(uri);
    if (!url) {
      return null;
    }

    const uid = url.searchParams.get('uid');
    const code = url.searchParams.get('code');
    const host = url.searchParams.get('host');
    if (!uid || !code || !host) {
      console.error("MFA: lien d'enrôlement push incomplet");
      return null;
    }

    // Reconstitue l'URL du QR code pour appliquer les mêmes vérifications
    const activationUrl = `${host.replace(/\/+$/, '')}/users/${encodeURIComponent(uid)}/methods/push/${code}`;
    const activation = this.pushService.parseActivationUrl(activationUrl);
    if (!activation) {
      console.error("MFA: lien d'enrôlement push refusé (serveur ou code invalide)");
    }
    return activation;
  }

  /**
   * Traite un lien ouvert depuis l'extérieur (voir MfaEnrollmentLinkService) :
   * un lien d'enrôlement push valide est mis en attente de confirmation, les autres sont ignorés.
   */
  public async handleEnrollmentUri(uri: string): Promise<void> {
    if (!getPushLinkUrl(uri)) {
      return;
    }

    // Au démarrage à froid, le lien arrive avant le chargement du tenant :
    // otpApiUrl, nécessaire à la vérification du lien, n'est pas encore disponible
    await this.multiTenantService.waitUntilReady();

    const activation = this.parsePushUri(uri);
    if (!activation) {
      return;
    }

    // Android rejoue l'intent de lancement à chaque recréation de l'activité :
    // sans cette déduplication, un lien déjà utilisé serait reproposé.
    const fingerprint = linkFingerprint(uri);
    // Même lien reçu deux fois au démarrage (`getLaunchUrl` et `appUrlOpen`) : déjà en attente
    if (
      this.pendingFingerprint === fingerprint ||
      localStorage.getItem(HANDLED_ENROLLMENT_KEY) === fingerprint
    ) {
      return;
    }

    // Le listener natif s'exécute hors de la zone Angular : sans ce `run`,
    // l'`async` pipe ne serait pas ré-évalué.
    this.zone.run(() => {
      this.pendingFingerprint = fingerprint;
      this.pendingEnrollmentSubject.next(activation);
      void redirectToMfa(this.router);
    });
  }
}
