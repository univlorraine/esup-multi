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

import { HttpBackend, HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

/** Appareil déclaré à esup-otp-api lors de l'activation (affiché dans OTP-Manager). */
export interface PushDevice {
  platform: string;
  manufacturer: string;
  model: string;
}

export interface PushActivationResponse {
  code: string;
  tokenSecret: string;
  hostName?: string;
}

/**
 * Appels aux routes publiques `/users/*` d'esup-otp-api.
 */
@Injectable({ providedIn: 'root' })
export class PushApiService {
  // HttpBackend contourne les intercepteurs : l'AuthInterceptor rejouerait une
  // réponse 401 d'esup-otp-api avec le jeton de session Multi dans le corps.
  private readonly http = new HttpClient(inject(HttpBackend));

  /**
   * Enrôle l'appareil avec le code d'activation affiché par OTP-Manager.
   * Sans jeton FCM, l'activation n'est acceptée que si le serveur autorise le mode pending.
   * Code invalide ou expiré : erreur HTTP 401.
   */
  public activate(
    apiUrl: string,
    uid: string,
    activationCode: string,
    gcmId: string | null, // token FCM
    device: PushDevice,
  ): Observable<PushActivationResponse> {
    const segments = [
      'users',
      uid,
      'methods',
      'push',
      'activate',
      activationCode,
      ...(gcmId ? [gcmId] : []),
      device.platform,
      device.manufacturer,
      device.model,
    ];
    return this.http.post<PushActivationResponse>(this.buildUrl(apiUrl, segments), null);
  }

  public deactivate(apiUrl: string, uid: string, tokenSecret: string) {
    const segments = ['users', uid, 'methods', 'push', tokenSecret];

    return this.http.delete<void>(this.buildUrl(apiUrl, segments));
  }

  public accept(apiUrl: string, uid: string, lt: string, tokenSecret: string) {
    const segments = ['users', uid, 'methods', 'push', lt, tokenSecret];

    return this.http.post<void>(this.buildUrl(apiUrl, segments), null);
  }

  public reject(apiUrl: string, uid: string, lt: string, tokenSecret: string) {
    const segments = ['users', uid, 'methods', 'push', lt, tokenSecret, 'reject'];

    return this.http.post<void>(this.buildUrl(apiUrl, segments), null);
  }

  private buildUrl(apiUrl: string, segments: string[]): string {
    return [apiUrl.replace(/\/+$/, ''), ...segments.map(encodeURIComponent)].join('/');
  }
}
