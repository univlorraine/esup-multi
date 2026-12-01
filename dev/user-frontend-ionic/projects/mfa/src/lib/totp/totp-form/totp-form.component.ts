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

import { Component, EventEmitter, inject, Output } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { IonButton, IonInput, IonItem, IonLabel, IonRow, ToastController } from '@ionic/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { getAuthenticatedUsername } from '@multi/shared';
import { MfaService } from '../../mfa.service';
import { TotpAccount } from '../totp.repository';

// Clé valide en base32 : lettres A à Z et chiffres 2 à 7
const totpSecretValidator = (control: AbstractControl): ValidationErrors | null =>
  /^[A-Z2-7]+$/.test(normalizeTotpSecret(control.value)) ? null : { totpSecret: true };

// Retire les espaces et les '=' et met en majuscules
const normalizeTotpSecret = (secret: string | null): string =>
  (secret ?? '').replace(/[\s=]/g, '').toUpperCase();

@Component({
  selector: 'app-totp-form',
  templateUrl: './totp-form.component.html',
  styleUrls: ['../../../../../../src/theme/app-theme/styles/mfa/mfa-form.component.scss'],
  imports: [IonButton, IonInput, IonItem, IonLabel, IonRow, ReactiveFormsModule, TranslatePipe],
})
export class TotpFormComponent {
  @Output() saved = new EventEmitter<void>();
  private toastController = inject(ToastController);
  private readonly mfaService = inject(MfaService);
  private translateService = inject(TranslateService);

  protected saving = false;

  totpForm = new FormGroup({
    secret: new FormControl('', [Validators.required, totpSecretValidator]),
  });

  onSubmit() {
    if (this.totpForm.invalid || this.saving) {
      return;
    }

    this.saving = true;
    this.mfaService.enrollTotp(this.buildTotpAccount()).subscribe({
      next: () => this.saved.emit(),
      error: async () => {
        console.error("MFA: impossible d'enregistrer le compte TOTP");
        this.saving = false;
        const toast = await this.toastController.create({
          message: this.translateService.instant('MFA.FACTOR.TOTP.ENROLL_ERROR'),
          duration: 3000,
          icon: 'alert-circle-outline',
        });
        await toast.present();
      },
    });
  }

  private buildTotpAccount(): TotpAccount {
    return {
      secret: normalizeTotpSecret(this.totpForm.getRawValue().secret),
      name: getAuthenticatedUsername() ?? '',
      issuer: '',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    };
  }
}
