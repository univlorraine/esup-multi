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
import { Component, EventEmitter, inject, Output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonRow,
  Platform,
  ToastController,
} from '@ionic/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { startWith, switchMap } from 'rxjs/operators';
import { getAuthenticatedUsername } from '@multi/shared';
import { MfaService } from '../../mfa.service';

@Component({
  selector: 'app-push-form',
  templateUrl: './push-form.component.html',
  styleUrls: ['../../../../../../src/theme/app-theme/styles/mfa/mfa-form.component.scss'],
  imports: [
    AsyncPipe,
    IonButton,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonRow,
    ReactiveFormsModule,
    TranslatePipe,
  ],
})
export class PushFormComponent {
  @Output() saved = new EventEmitter<void>();
  private toastController = inject(ToastController);
  private readonly mfaService = inject(MfaService);
  private translateService = inject(TranslateService);

  private readonly platform = inject(Platform);

  protected saving = false;

  // Réévalué au retour dans l'application (l'utilisateur a pu modifier les réglages)
  protected readonly notificationsDenied$ = this.platform.resume.pipe(
    startWith(undefined),
    switchMap(() => this.mfaService.arePushNotificationsDenied()),
  );

  pushForm = new FormGroup({
    name: new FormControl(getAuthenticatedUsername() ?? '', Validators.required),
    secret: new FormControl('', [Validators.required, Validators.pattern(/^\d+$/)]),
  });

  onSubmit() {
    if (this.pushForm.invalid || this.saving) {
      return;
    }

    const { name, secret } = this.pushForm.getRawValue();

    this.saving = true;
    this.mfaService.enrollPush(name.trim(), secret.trim()).subscribe({
      next: () => this.saved.emit(),
      error: async (error: unknown) => {
        console.error("MFA: impossible d'enrôler l'appareil pour la méthode push");
        this.saving = false;
        // 401 : code d'activation erroné, expiré, ou mode pending refusé par le serveur
        const invalidCode =
          error instanceof HttpErrorResponse && error.status === HttpStatusCode.Unauthorized;
        const toast = await this.toastController.create({
          message: invalidCode
            ? this.translateService.instant('MFA.FACTOR.PUSH.ENROLL_INVALID_CODE')
            : this.translateService.instant('MFA.FACTOR.PUSH.ENROLL_ERROR'),
          duration: 3000,
          icon: 'alert-circle-outline',
        });
        await toast.present();
      },
    });
  }
}
