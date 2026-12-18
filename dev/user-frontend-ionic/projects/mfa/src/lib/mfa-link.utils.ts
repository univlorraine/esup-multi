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

import { NavigationEnd, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { filter } from 'rxjs/operators';

/**
 * Empreinte non cryptographique d'un lien d'enrôlement (FNV-1a doublé). Le lien
 * contient un secret ou un code d'activation : on ne persiste que cette empreinte.
 */
export function linkFingerprint(uri: string): string {
  let first = 0x811c9dc5;
  let second = 0x01000193;

  for (let index = 0; index < uri.length; index++) {
    const code = uri.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193) >>> 0;
    second = Math.imul(second ^ code, 0x85ebca6b) >>> 0;
  }

  return `${first.toString(16)}${second.toString(16)}`;
}

/**
 * Amène l'utilisateur sur l'écran MFA pour qu'il confirme un enrôlement reçu par lien.
 *
 * Au démarrage à froid, le lien est lu pendant l'initialisation de l'application :
 * la navigation initiale du routeur n'a pas encore eu lieu. On attend donc le
 * premier `NavigationEnd` avant de rediriger, sinon notre navigation serait
 * écrasée par la navigation initiale.
 */
export async function redirectToMfa(router: Router): Promise<void> {
  if (router.url.startsWith('/mfa')) {
    return;
  }

  if (!router.navigated) {
    await firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationEnd)));
  }

  await router.navigateByUrl('/mfa');
}
