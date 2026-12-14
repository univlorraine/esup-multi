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

import { inject, Injectable } from '@angular/core';
import { App, URLOpenListenerEvent } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { MFA_CONFIG, MfaFactor, MfaModuleConfig } from './mfa.config';
import { PushEnrollmentLinkService } from './push/push-enrollment-link.service';
import { TotpEnrollmentLinkService } from './totp/totp-enrollment-link.service';

/**
 * Écoute les liens d'enrôlement ouverts depuis l'extérieur de l'application et les
 * transmet aux services des méthodes configurées (TOTP, push).
 *
 * Un seul écouteur `appUrlOpen` pour tout le module : au démarrage à froid, Capacitor
 * ne délivre le lien qu'au premier écouteur enregistré, les suivants ne le reçoivent pas.
 */
@Injectable({
  providedIn: 'root',
})
export class MfaEnrollmentLinkService {
  private readonly config = inject<MfaModuleConfig>(MFA_CONFIG);
  private readonly totpEnrollmentLinkService = inject(TotpEnrollmentLinkService);
  private readonly pushEnrollmentLinkService = inject(PushEnrollmentLinkService);

  private isInitialized = false;

  /**
   * Branche l'écoute des liens d'enrôlement. À appeler une seule fois au
   * démarrage de l'application, via un `provideAppInitializer`.
   *
   * - `appUrlOpen` couvre l'app déjà lancée, et le démarrage à froid sur iOS
   *   (lien délivré une fois la vue affichée) ;
   * - `getLaunchUrl` couvre le démarrage à froid quand le lien est déjà connu.
   */
  public async init(): Promise<void> {
    if (this.isInitialized || !Capacitor.isNativePlatform()) {
      return;
    }

    this.isInitialized = true;

    await App.addListener('appUrlOpen', (event: URLOpenListenerEvent) => this.handleUri(event.url));

    const launchUrl = await App.getLaunchUrl();
    if (launchUrl?.url) {
      this.handleUri(launchUrl.url);
    }
  }

  private handleUri(uri: string): void {
    if (this.isFactorAvailable('totp')) {
      this.totpEnrollmentLinkService.handleEnrollmentUri(uri);
    }
    if (this.isFactorAvailable('push')) {
      void this.pushEnrollmentLinkService.handleEnrollmentUri(uri);
    }
  }

  private isFactorAvailable(factorId: MfaFactor['id']): boolean {
    return this.config.availableFactors.some((factor) => factor.id === factorId);
  }
}
