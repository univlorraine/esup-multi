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
import { FirebaseMessaging } from '@capacitor-firebase/messaging';
import { Device } from '@capacitor/device';
import { forkJoin, from, Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { MultiTenantService } from '@multi/shared';
import { PushApiService, PushDevice } from './push-api.service';
import { PushAccount, PushRepository } from './push.repository';

/** Informations d'activation lues dans le QR code ou deeplink généré par OTP-Manager. */
export interface PushActivation {
  uid: string;
  activationCode: string;
}

/** Pour vérifier l'url fournie par le QRCode */
const ACTIVATION_PATH = /^([^/]+)\/methods\/push\/(\d+)$/;
const HTTP_SCHEME = /^https?:\/\//i;

/** URL sans son schéma http(s)://, null pour un autre schéma. */
function removeHttpScheme(url: string): string | null {
  return HTTP_SCHEME.test(url) ? url.replace(HTTP_SCHEME, '') : null;
}

@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly multiTenantService = inject(MultiTenantService);
  private readonly pushApiService = inject(PushApiService);
  private readonly pushRepository = inject(PushRepository);

  public getPushAccount(): Observable<PushAccount | null> {
    return this.pushRepository.getPushAccount();
  }

  /** Teste si l'utilisateur a accepté ou non les notifications pour l'app
   * => permet d'afficher un message d'avertissement concernant le push */
  public areNotificationsDenied(): Observable<boolean> {
    return from(FirebaseMessaging.checkPermissions()).pipe(
      map(({ receive }) => receive === 'denied'),
      catchError(() => of(false)),
    );
  }

  /**
   * Enrôle l'appareil auprès d'esup-otp-api du tenant courant, puis enregistre le compte.
   * Le jeton FCM est envoyé même si l'utilisateur refuse les notifications : il suffira de
   * les réactiver dans les réglages, sans nouvel enrôlement (en attendant, mode pending :
   * les demandes ne sont visibles qu'à l'ouverture de l'application).
   */
  public enroll(uid: string, activationCode: string): Observable<PushAccount> {
    const apiUrl = this.getOtpApiUrl();
    if (!apiUrl) {
      return throwError(() => new Error("MFA: adresse d'esup-otp-api non configurée (otpApiUrl)"));
    }

    // La demande d'autorisation précède la récupération du jeton
    return this.requestNotificationPermission().pipe(
      switchMap(() =>
        forkJoin([this.getGcmId(), this.getDevice()]).pipe(
          switchMap(([gcmId, device]) =>
            this.pushApiService.activate(apiUrl, uid, activationCode, gcmId, device).pipe(
              map((response): PushAccount => ({
                apiUrl,
                uid,
                tokenSecret: response.tokenSecret,
                hostName: response.hostName,
                gcmId,
              })),
            ),
          ),
          switchMap((account) =>
            this.pushRepository.savePushAccount(account).pipe(map(() => account)),
          ),
        ),
      ),
    );
  }

  /**
   * Enrôle l'appareil à partir de l'URL d'activation d'un QR code.
   * Renvoie null si l'URL n'est pas reconnue (voir parseActivationUrl).
   */
  public enrollFromActivationUrl(url: string): Observable<PushAccount | null> {
    const activation = this.parseActivationUrl(url);
    return activation ? this.enroll(activation.uid, activation.activationCode) : of(null);
  }

  /**
   * Lit le QR code d'activation `<otpApiUrl>/users/:uid/methods/push/:code`.
   * Renvoie null si le contenu ne correspond pas ou désigne un autre serveur que celui du tenant.
   */
  public parseActivationUrl(content: string): PushActivation | null {
    let apiUrl = this.getOtpApiUrl();
    if (!apiUrl) {
      return null;
    }

    // otp-api génère parfois le QR code avec une url http. On prend en compte les 2 schémas pour la validation
    // Dans tous les cas, on n'appelle pas directement l'url pour les requêtes, c'est la valeur de otpApiUrl qui
    // est utilisée
    apiUrl = `${removeHttpScheme(apiUrl).replace(/\/+$/, '')}/users/`;
    const qrUrl = removeHttpScheme(content.trim());
    if (qrUrl === null || !qrUrl.toLowerCase().startsWith(apiUrl.toLowerCase())) {
      return null;
    }

    // On extrait le code et le login de l'url
    const match = ACTIVATION_PATH.exec(qrUrl.slice(apiUrl.length));
    if (!match) {
      return null;
    }

    try {
      return { uid: decodeURIComponent(match[1]), activationCode: match[2] };
    } catch {
      // Encodage de l'identifiant invalide
      return null;
    }
  }

  public desync(pushAccount: PushAccount) {
    return this.pushApiService
      .deactivate(pushAccount.apiUrl, pushAccount.uid, pushAccount.tokenSecret)
      .pipe(switchMap(() => this.pushRepository.deletePushAccount()));
  }

  public acceptPush(lt: string) {
    return this.getPushAccount().pipe(
      switchMap((pushAccount) => {
        if (!pushAccount) {
          return of(void 0);
        }

        return this.pushApiService.accept(
          pushAccount.apiUrl,
          pushAccount.uid,
          lt,
          pushAccount.tokenSecret,
        );
      }),
    );
  }

  public rejectPush(lt: string) {
    return this.getPushAccount().pipe(
      switchMap((pushAccount) => {
        if (!pushAccount) {
          return of(void 0);
        }

        return this.pushApiService.reject(
          pushAccount.apiUrl,
          pushAccount.uid,
          lt,
          pushAccount.tokenSecret,
        );
      }),
    );
  }

  private getOtpApiUrl(): string | null {
    try {
      return this.multiTenantService.getModuleConfiguration('mfa.otpApiUrl');
    } catch {
      return null;
    }
  }

  private requestNotificationPermission(): Observable<void> {
    return from(FirebaseMessaging.requestPermissions()).pipe(
      map(() => undefined),
      catchError(() => of(undefined)),
    );
  }

  /** Token FCM de l'appareil */
  private getGcmId(): Observable<string | null> {
    return from(FirebaseMessaging.getToken()).pipe(
      map(({ token }) => token || null),
      catchError(() => {
        console.error('MFA: jeton FCM indisponible, enrôlement push sans notification');
        return of(null);
      }),
    );
  }

  /** Retourne les informations du device utiles à l'enrôlement */
  private getDevice(): Observable<PushDevice> {
    return from(Device.getInfo()).pipe(
      map(({ platform, manufacturer, model }) => ({ platform, manufacturer, model })),
    );
  }
}
