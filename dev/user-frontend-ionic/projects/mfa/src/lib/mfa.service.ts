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
import {
  CapacitorBarcodeScanner,
  CapacitorBarcodeScannerTypeHint,
} from '@capacitor/barcode-scanner';
import { TranslateService } from '@ngx-translate/core';
import {
  BehaviorSubject,
  combineLatest,
  defaultIfEmpty,
  firstValueFrom,
  Observable,
  of,
} from 'rxjs';
import { filter, map, shareReplay, switchMap, take, tap } from 'rxjs/operators';
import { MFA_CONFIG, MfaFactor, MfaModuleConfig } from './mfa.config';
import { PushEnrollmentLinkService } from './push/push-enrollment-link.service';
import { PushAccount } from './push/push.repository';
import { PushActivation, PushService } from './push/push.service';
import { TotpEnrollmentLinkService } from './totp/totp-enrollment-link.service';
import { TotpAccount, TotpRepository } from './totp/totp.repository';

/**
 * Code d'erreur retourné par barcode-scanner lorsque l'utilisateur annule le scan
 */
const CANCEL_SCAN_CODE = 'OS-PLUG-BARC-0006';
/**
 * Code d'erreur retourné par barcode-scanner lorsque l'accès à la caméra est refusé
 */
const CAMERA_DENIED_SCAN_CODE = 'OS-PLUG-BARC-0007';
/**
 * Préfixe de l'url concernant le TOTP
 */
const TOTP_URI_PREFIX = 'otpauth://totp/';

/**
 * Résultat d'un enrôlement par QR code, pour que la page affiche le bon message :
 * la méthode reconnue, 'unknown' si le QR code n'est pas reconnu, 'cancelled' si le scan est annulé,
 * 'cameraDenied' si l'accès à la caméra est refusé.
 */
export type QrCodeEnrollmentResult = MfaFactor['id'] | 'unknown' | 'cancelled' | 'cameraDenied';

/**
 * Résultat du scan : le contenu lu, ou la raison pour laquelle il n'y en a pas.
 */
type QrCodeScanResult =
  { status: 'scanned'; qrContent: string } | { status: 'cancelled' | 'cameraDenied' };

@Injectable({
  providedIn: 'root',
})
export class MfaService {
  private readonly config = inject<MfaModuleConfig>(MFA_CONFIG);
  private readonly totpRepository = inject(TotpRepository);
  private readonly totpEnrollmentLinkService = inject(TotpEnrollmentLinkService);
  private readonly pushService = inject(PushService);
  private readonly pushEnrollmentLinkService = inject(PushEnrollmentLinkService);
  private readonly translateService = inject(TranslateService);

  private readonly totpAccountRefreshSubject = new BehaviorSubject<void>(undefined);
  private readonly totpJustEnrolledSubject = new BehaviorSubject<boolean>(false);
  private readonly pushAccountRefreshSubject = new BehaviorSubject<void>(undefined);

  /** Enrôlement TOTP reçu par lien, en attente de confirmation par l'utilisateur. */
  public readonly pendingTotpEnrollment$ = this.totpEnrollmentLinkService.pendingEnrollment$;

  /** Enrôlement push reçu par lien, en attente de confirmation par l'utilisateur. */
  public readonly pendingPushEnrollment$ = this.pushEnrollmentLinkService.pendingEnrollment$;

  public readonly totpAccount$: Observable<TotpAccount | null> =
    this.totpAccountRefreshSubject.pipe(
      switchMap(() => this.totpRepository.getTotpAccount()),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

  public readonly pushAccount$: Observable<PushAccount | null> =
    this.pushAccountRefreshSubject.pipe(
      switchMap(() => this.pushService.getPushAccount()),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

  /**
   * Vrai juste après un enrôlement TOTP (scan, lien ou saisie manuelle),
   * pour rappeler à l'utilisateur de finaliser l'activation sur OTP-Manager.
   */
  public readonly totpJustEnrolled$ = this.totpJustEnrolledSubject.asObservable();

  private readonly factorEnabled: Record<MfaFactor['id'], () => Observable<boolean>> = {
    totp: () => this.totpAccount$.pipe(map((account) => !!account)),
    push: () => this.pushAccount$.pipe(map((account) => !!account)),
  };

  /**
   * On récupère les facteurs déclarés dans la conf du fichier environment
   * et on check s'ils sont déjà actifs ou non pour l'utilisateur sur le device.
   */
  private readonly factorStates$ = combineLatest(
    this.config.availableFactors.map((factor) =>
      this.factorEnabled[factor.id]().pipe(map((enabled) => ({ factor, enabled }))),
    ),
  ).pipe(defaultIfEmpty([]));

  /** Observable qui écoute factorState et indique quels facteurs sont actifs sur le device */
  public readonly activeFactors$: Observable<MfaFactor[]> = this.factorStates$.pipe(
    map((factors) => factors.filter(({ enabled }) => enabled).map(({ factor }) => factor)),
  );

  /** Observable qui écoute factorState et indique quels facteurs sont inactifs sur le device */
  public readonly inactiveFactors$: Observable<MfaFactor[]> = this.factorStates$.pipe(
    map((factors) => factors.filter(({ enabled }) => !enabled).map(({ factor }) => factor)),
  );

  /**
   * Scanne un QR code et lance l'enrôlement de la méthode correspondante.
   */
  public async enrollFromQrCode(): Promise<QrCodeEnrollmentResult> {
    const scan = await this.scanQrCode();
    if (scan.status !== 'scanned') {
      return scan.status;
    }

    const qrContent = scan.qrContent;
    const factorId = this.getFactorIdFromQrContent(qrContent);
    switch (factorId) {
      case 'totp':
        // Ouvre la fenêtre de confirmation de l'écran MFA
        return this.totpEnrollmentLinkService.setPendingEnrollment(qrContent) ? 'totp' : 'unknown';
      case 'push': {
        // Enrôlement du push
        const account = await firstValueFrom(this.pushService.enrollFromActivationUrl(qrContent));
        if (!account) {
          return 'unknown';
        }
        this.pushAccountRefreshSubject.next();
        return 'push';
      }
      default:
        return 'unknown';
    }
  }

  /**
   * Enregistre un compte TOTP et rafraîchit l'état des facteurs.
   * L'abonnement reste à la charge de l'appelant (feedback visuel, erreurs).
   */
  public enrollTotp(account: TotpAccount): Observable<void> {
    return this.totpEnrollmentLinkService.enroll(account).pipe(
      tap(() => {
        this.totpJustEnrolledSubject.next(true);
        this.refreshTotpAccount();
      }),
    );
  }

  /**
   * Indique si l'utilisateur refuse les notifications sur son device pour l'app
   */
  public arePushNotificationsDenied(): Observable<boolean> {
    return this.pushService.areNotificationsDenied();
  }

  /**
   * Enrôle un compte push et rafraîchit l'état des facteurs.
   * L'abonnement reste à la charge de l'appelant (feedback visuel, erreurs).
   */
  public enrollPush(uid: string, activationCode: string): Observable<PushAccount> {
    return this.pushService
      .enroll(uid, activationCode)
      .pipe(tap(() => this.pushAccountRefreshSubject.next()));
  }

  /**
   * Enrôle l'appareil avec l'enrôlement push reçu par lien, une fois confirmé par l'utilisateur.
   * L'abonnement reste à la charge de l'appelant (feedback visuel, erreurs).
   */
  public enrollPushFromLink(activation: PushActivation): Observable<PushAccount> {
    return this.pushEnrollmentLinkService
      .enroll(activation)
      .pipe(tap(() => this.pushAccountRefreshSubject.next()));
  }

  /** Abandonne l'enrôlement push en attente. */
  public cancelPushEnrollment(): void {
    this.pushEnrollmentLinkService.discard();
  }

  /** Supprime le facteur demandé et rafraîchit l'état des facteurs. */
  public deleteFactor(factor: MfaFactor): Observable<void> {
    switch (factor.id) {
      case 'totp':
        return this.totpRepository.deleteTotpAccount().pipe(
          tap(() => {
            this.totpEnrollmentLinkService.forgetLastEnrollment();
            this.clearTotpJustEnrolled();
            this.refreshTotpAccount();
          }),
        );
      case 'push':
        return this.pushAccount$.pipe(
          take(1),
          filter((value) => !!value),
          switchMap((pushAccount) =>
            this.pushService.desync(pushAccount).pipe(
              tap(() => {
                this.pushAccountRefreshSubject.next();
              }),
            ),
          ),
        );

      default:
        return of(void 0);
    }
  }

  /** Masque le rappel OTP-Manager affiché après un enrôlement TOTP. */
  public clearTotpJustEnrolled(): void {
    this.totpJustEnrolledSubject.next(false);
  }

  /** Abandonne l'enrôlement TOTP en attente. */
  public cancelTotpEnrollment(): void {
    this.totpEnrollmentLinkService.discard();
  }

  /** Force la relecture du compte TOTP (utile après un enrôlement manuel). */
  public refreshTotpAccount(): void {
    this.totpAccountRefreshSubject.next();
  }

  /**
   * Ouvre la caméra et renvoie le contenu du QR code,
   * ou la raison de l'échec si l'utilisateur annule ou refuse l'accès à la caméra.
   */
  private async scanQrCode(): Promise<QrCodeScanResult> {
    try {
      const result = await CapacitorBarcodeScanner.scanBarcode({
        hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
        scanInstructions: this.translateService.instant('MFA.SCAN.INSTRUCTIONS'),
      });
      return { status: 'scanned', qrContent: result.ScanResult };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === CANCEL_SCAN_CODE) {
        return { status: 'cancelled' };
      }
      if (code === CAMERA_DENIED_SCAN_CODE) {
        return { status: 'cameraDenied' };
      }
      throw error;
    }
  }

  /**
   * Indique à quelle méthode correspond le contenu d'un QR code scanné.
   * Renvoie null si le QR code n'est pas reconnu.
   */
  private getFactorIdFromQrContent(qrContent: string): MfaFactor['id'] | null {
    if (qrContent.trim().toLowerCase().startsWith(TOTP_URI_PREFIX)) {
      return 'totp';
    }

    if (this.pushService.parseActivationUrl(qrContent)) {
      return 'push';
    }

    return null;
  }
}
