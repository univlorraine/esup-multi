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

import { AsyncPipe } from '@angular/common';
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Capacitor } from '@capacitor/core';
import {
  ActionSheetController,
  IonButton,
  IonButtons,
  IonContent,
  IonIcon,
  IonLabel,
  IonModal,
  NavController,
  Platform,
  ToastController,
} from '@ionic/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { filter, firstValueFrom, of, timeout } from 'rxjs';
import {
  CustomIconComponent,
  HeaderComponent,
  MultiTenantService,
  NavigationService,
} from '@multi/shared';
import { MfaFactorComponent, MfaFactorMenuAction } from './mfa-factor/mfa-factor.component';
import { MFA_CONFIG, MfaFactor, MfaModuleConfig } from './mfa.config';
import { MfaService } from './mfa.service';
import { PushNotificationsWarningComponent } from './push/push-notifications-warning/push-notifications-warning.component';
import { PushActivation } from './push/push.service';
import { TotpCodeComponent } from './totp/totp-code/totp-code.component';
import { TotpAccount } from './totp/totp.repository';

const TRANSLATIONS_TIMEOUT_MS = 5000;

@Component({
  selector: 'app-mfa',
  templateUrl: './mfa.page.html',
  styleUrls: ['../../../../src/theme/app-theme/styles/mfa/mfa.page.scss'],
  standalone: true,
  imports: [
    HeaderComponent,
    IonContent,
    TranslatePipe,
    IonButton,
    CustomIconComponent,
    IonIcon,
    IonLabel,
    MfaFactorComponent,
    TotpCodeComponent,
    IonModal,
    AsyncPipe,
    IonButtons,
    PushNotificationsWarningComponent,
  ],
})
export class MfaPage {
  protected readonly config = inject<MfaModuleConfig>(MFA_CONFIG);
  private readonly mfaService = inject(MfaService);
  private actionSheetController = inject(ActionSheetController);
  private navController = inject(NavController);
  private translateService = inject(TranslateService);
  private toastController = inject(ToastController);
  private platform = inject(Platform);
  private multiTenantService = inject(MultiTenantService);
  private navigationService = inject(NavigationService);

  protected readonly totpAccount$ = this.mfaService.totpAccount$;

  /** Facteurs présents dans la configuration et activés par l'utilisateur. */
  protected readonly activeFactors$ = this.mfaService.activeFactors$;

  /** Facteurs de la configuration pas encore activés : le bouton d'ajout reste proposé. */
  protected readonly inactiveFactors$ = this.mfaService.inactiveFactors$;

  /** Affiche le rappel OTP-Manager uniquement juste après un enrôlement. */
  protected readonly totpJustEnrolled$ = this.mfaService.totpJustEnrolled$;

  /** L'enrôlement n'est possible que sur mobile. */
  protected readonly isNativePlatform = Capacitor.isNativePlatform();

  /** Adresse d'OTP-Manager de l'établissement, null si elle n'est pas configurée. */
  protected readonly otpManagerUrl = this.getOtpManagerUrl();

  /** Facteur dont le « Plus d'info » est ouvert. */
  protected infoFactor: MfaFactor | null = null;

  constructor() {
    // Enrôlement TOTP en attente (deep link ou scan) : on demande confirmation à l'utilisateur
    this.mfaService.pendingTotpEnrollment$
      .pipe(
        filter((account): account is TotpAccount => account !== null),
        takeUntilDestroyed(),
      )
      .subscribe((account) => void this.openTotpEnrollmentConfirm(account));

    // Enrôlement PUSH en attente (deep link ou scan) : on demande confirmation à l'utilisateur
    this.mfaService.pendingPushEnrollment$
      .pipe(
        filter((activation): activation is PushActivation => activation !== null),
        takeUntilDestroyed(),
      )
      .subscribe((activation) => void this.openPushEnrollmentConfirm(activation));

    // Rappel OTP-Manager masqué quand l'app passe en arrière-plan
    this.platform.pause
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.mfaService.clearTotpJustEnrolled());
  }

  // Rappel OTP-Manager masqué dès qu'on quitte la page
  ionViewDidLeave() {
    this.mfaService.clearTotpJustEnrolled();
  }

  protected onFactorAction(factor: MfaFactor, action: MfaFactorMenuAction): void {
    if (action === 'info') {
      this.infoFactor = factor;
      return;
    }

    void this.openFactorDeletionConfirm(factor);
  }

  protected closeFactorInfo(): void {
    this.infoFactor = null;
  }

  // Ouvre OTP-Manager dans le navigateur du téléphone
  protected openOtpManager(): void {
    if (this.otpManagerUrl) {
      void this.navigationService.openExternalLink(this.otpManagerUrl);
    }
  }

  // Lit l'adresse dans la configuration du tenant
  private getOtpManagerUrl(): string | null {
    try {
      return this.multiTenantService.getModuleConfiguration('mfa.otpManagerUrl');
    } catch {
      // Configuration absente : le bouton est masqué
      return null;
    }
  }

  // Menu en bas d'écran : confirmer ou annuler l'enregistrement du compte TOTP
  private async openTotpEnrollmentConfirm(account: TotpAccount) {
    await this.waitForTranslations();
    const existingAccount = await firstValueFrom(this.totpAccount$);
    // Affiche le compte et l'émetteur, pour repérer un QR code d'un autre service
    const accountLabel = account.issuer ? `${account.name} (${account.issuer})` : account.name;
    const enrollMessage = [
      this.translateService.instant('MFA.FACTOR.TOTP.ENROLL'),
      this.translateService.instant('MFA.FACTOR.TOTP.ENROLL_ACCOUNT', { account: accountLabel }),
    ].join(' ');
    // Avertit si un compte TOTP est déjà enregistré sur ce téléphone
    const message = existingAccount
      ? `${enrollMessage} ${this.translateService.instant('MFA.FACTOR.TOTP.ENROLL_OVERRIDE')}`
      : enrollMessage;

    const actionSheet = await this.actionSheetController.create({
      header: this.translateService.instant('MFA.FACTOR.TOTP.TITLE'),
      subHeader: message,
      buttons: [
        {
          text: this.translateService.instant('MFA.ACTIONS.CONFIRM'),
          data: 'confirm',
        },
        {
          text: this.translateService.instant('MFA.ACTIONS.CANCEL'),
          role: 'cancel',
        },
      ],
    });
    await actionSheet.present();

    const { data } = await actionSheet.onDidDismiss();
    if (data === 'confirm') {
      this.confirmTotpEnrollment(account);
    } else {
      this.mfaService.cancelTotpEnrollment();
    }
  }

  // Menu en bas d'écran : confirmer ou annuler la suppression de la méthode
  private async openFactorDeletionConfirm(factor: MfaFactor) {
    const deleteKey = `MFA.FACTOR.${factor.id.toUpperCase()}.DELETE`;

    const actionSheet = await this.actionSheetController.create({
      header: this.translateService.instant(`${deleteKey}.TITLE`),
      subHeader: this.translateService.instant(`${deleteKey}.CONTENT`),
      buttons: [
        {
          text: this.translateService.instant('MFA.ACTIONS.DELETE'),
          role: 'destructive',
          data: 'delete',
        },
        {
          text: this.translateService.instant('MFA.ACTIONS.CANCEL'),
          role: 'cancel',
        },
      ],
    });
    await actionSheet.present();

    const { data } = await actionSheet.onDidDismiss();
    if (data === 'delete') {
      this.deleteFactor(factor);
    }
  }

  private deleteFactor(factor: MfaFactor): void {
    this.mfaService.deleteFactor(factor).subscribe({
      next: () =>
        void this.showToast(
          `MFA.FACTOR.${factor.id.toUpperCase()}.DELETE.SUCCESS`,
          'checkmark-circle-outline',
        ),
      error: () => console.error('MFA: impossible de supprimer le facteur', factor.id),
    });
  }

  // Menu en bas d'écran : confirmer ou annuler l'activation des notifications reçue par lien
  private async openPushEnrollmentConfirm(activation: PushActivation) {
    await this.waitForTranslations();
    const existingAccount = await firstValueFrom(this.mfaService.pushAccount$);
    const enrollMessage = [
      this.translateService.instant('MFA.FACTOR.PUSH.ENROLL'),
      this.translateService.instant('MFA.FACTOR.PUSH.ENROLL_ACCOUNT', { account: activation.uid }),
    ].join(' ');
    // Avertit si des notifications sont déjà activées sur ce téléphone
    const message = existingAccount
      ? `${enrollMessage} ${this.translateService.instant('MFA.FACTOR.PUSH.ENROLL_OVERRIDE')}`
      : enrollMessage;

    const actionSheet = await this.actionSheetController.create({
      header: this.translateService.instant('MFA.FACTOR.PUSH.TITLE'),
      subHeader: message,
      buttons: [
        {
          text: this.translateService.instant('MFA.ACTIONS.CONFIRM'),
          data: 'confirm',
        },
        {
          text: this.translateService.instant('MFA.ACTIONS.CANCEL'),
          role: 'cancel',
        },
      ],
    });
    await actionSheet.present();

    const { data } = await actionSheet.onDidDismiss();
    if (data === 'confirm') {
      this.confirmPushEnrollment(activation);
    } else {
      this.mfaService.cancelPushEnrollment();
    }
  }

  private confirmPushEnrollment(activation: PushActivation): void {
    this.mfaService.enrollPushFromLink(activation).subscribe({
      error: (error: unknown) => {
        console.error("MFA: impossible d'enrôler l'appareil pour la méthode push");
        // L'enrôlement reste en attente : on l'abandonne pour ne pas le reproposer
        this.mfaService.cancelPushEnrollment();
        void this.showToast(this.getPushEnrollErrorKey(error));
      },
    });
  }

  private confirmTotpEnrollment(account: TotpAccount): void {
    this.mfaService.enrollTotp(account).subscribe({
      error: (e) => console.error("MFA: impossible d'enregistrer le compte TOTP", e),
    });
  }

  // Menu en bas d'écran : scanner un QR code, saisir la clé manuellement ou annuler
  async openAddMenu() {
    const actionSheet = await this.actionSheetController.create({
      header: this.translateService.instant('MFA.ADD_MENU.HEADER'),
      buttons: [
        {
          text: this.translateService.instant('MFA.ADD_MENU.SCAN'),
          data: 'scan',
        },
        {
          text: this.translateService.instant('MFA.ADD_MENU.MANUAL'),
          data: 'manual',
        },
        {
          text: this.translateService.instant('MFA.ADD_MENU.CANCEL'),
          role: 'cancel',
        },
      ],
    });
    await actionSheet.present();

    const { data } = await actionSheet.onDidDismiss();
    if (data === 'scan') {
      await this.scanQRCode();
    }
    if (data === 'manual') {
      await this.navController.navigateForward('/mfa/manual');
    }
  }

  // Scanne un QR code puis informe l'utilisateur du résultat
  private async scanQRCode() {
    try {
      const result = await this.mfaService.enrollFromQrCode();
      switch (result) {
        case 'unknown':
          await this.showToast('MFA.SCAN.UNKNOWN');
          break;
        case 'cameraDenied':
          await this.showToast('MFA.SCAN.CAMERA_DENIED');
          break;
      }
    } catch (error) {
      console.error('MFA: erreur pendant le scan du QR code', error);
      // Erreur d'esup-otp-api lors de l'activation push, ou erreur de scan
      await this.showToast(
        error instanceof HttpErrorResponse ? this.getPushEnrollErrorKey(error) : 'MFA.SCAN.ERROR',
      );
    }
  }

  // 401 : code d'activation erroné ou expiré
  private getPushEnrollErrorKey(error: unknown): string {
    return error instanceof HttpErrorResponse && error.status === HttpStatusCode.Unauthorized
      ? 'MFA.FACTOR.PUSH.ENROLL_INVALID_CODE'
      : 'MFA.FACTOR.PUSH.ENROLL_ERROR';
  }

  /**
   * Au démarrage à froid par un lien, la confirmation peut s'ouvrir avant le chargement
   * des traductions : on attend qu'une clé du module soit traduite (5 s au plus).
   */
  private async waitForTranslations(): Promise<void> {
    const key = 'MFA.ACTIONS.CONFIRM';
    await firstValueFrom(
      this.translateService.stream(key).pipe(
        filter((translation) => translation !== key),
        timeout({ first: TRANSLATIONS_TIMEOUT_MS, with: () => of(key) }),
      ),
    );
  }

  private async showToast(messageKey: string, icon = 'alert-circle-outline') {
    const toast = await this.toastController.create({
      message: this.translateService.instant(messageKey),
      duration: 3000,
      icon,
    });
    await toast.present();
  }
}
