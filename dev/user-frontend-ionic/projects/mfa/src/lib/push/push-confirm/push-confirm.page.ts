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

import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonLabel, ToastController } from '@ionic/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CustomIconComponent, HeaderComponent, NavigationService } from '@multi/shared';
import { MFA_CONFIG, MfaModuleConfig } from '../../mfa.config';
import { PushService } from '../push.service';

@Component({
  selector: 'app-mfa-push-confirm',
  templateUrl: './push-confirm.page.html',
  styleUrls: ['../../../../../../src/theme/app-theme/styles/mfa/mfa-push-confirm.page.scss'],
  standalone: true,
  imports: [HeaderComponent, IonContent, TranslatePipe, CustomIconComponent, IonButton, IonLabel],
})
export class MfaPushConfirmPage implements OnInit {
  protected readonly config = inject<MfaModuleConfig>(MFA_CONFIG);
  private readonly router = inject(Router);
  private readonly navigationService = inject(NavigationService);
  private readonly pushService = inject(PushService);
  private readonly toastController = inject(ToastController);
  private readonly translateService = inject(TranslateService);

  protected lt: string | null = null;

  ngOnInit(): void {
    const state = this.router.currentNavigation()?.extras.state;
    const lt = state ? state.lt : null;

    if (!lt) {
      console.warn('MfaPush could not find state');
      this.navigationService.navigateBack();
    }

    this.lt = lt;
  }

  accept() {
    if (!this.lt) {
      return;
    }

    this.pushService.acceptPush(this.lt).subscribe({
      next: () => {
        this.lt = null;
        void this.showToast('MFA.FACTOR.PUSH.SUCCESS', 'checkmark-circle-outline');
        this.navigationService.navigateBack();
      },
      error: (err) => {
        console.warn('Erreur accept mfa push', err);
        void this.showToast('MFA.FACTOR.PUSH.FAILURE', 'alert-circle-outline');
      },
    });
  }

  reject() {
    if (!this.lt) {
      return;
    }

    this.pushService.rejectPush(this.lt).subscribe({
      next: () => {
        this.lt = null;
        void this.showToast('MFA.FACTOR.PUSH.REJECTED', 'close-circle-outline');
        this.navigationService.navigateBack();
      },
      error: (err) => {
        console.warn('Erreur reject mfa push', err);
        void this.showToast('MFA.FACTOR.PUSH.FAILURE', 'alert-circle-outline');
      },
    });
  }

  private async showToast(messageKey: string, icon: string | undefined = undefined) {
    const toast = await this.toastController.create({
      message: this.translateService.instant(messageKey),
      duration: 3000,
      icon,
    });
    await toast.present();
  }
}
