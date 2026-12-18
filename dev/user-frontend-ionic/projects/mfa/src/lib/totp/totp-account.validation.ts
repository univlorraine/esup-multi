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

import { TotpAccount } from './totp.repository';

/** Algorithmes HMAC pris en charge par otpauth (RFC 6238). */
const SUPPORTED_ALGORITHMS = ['SHA1', 'SHA256', 'SHA512'];

/** Longueur minimale de la clé en base32 : 16 caractères, soit 80 bits. */
export const TOTP_SECRET_MIN_LENGTH = 16;

// Retire les espaces et les '=' et met en majuscules
export const normalizeTotpSecret = (secret: string | null): string =>
  (secret ?? '').replace(/[\s=]/g, '').toUpperCase();

// Clé valide en base32 (lettres A à Z et chiffres 2 à 7), d'une longueur suffisante
export const isValidTotpSecret = (secret: string): boolean =>
  /^[A-Z2-7]+$/.test(secret) && secret.length >= TOTP_SECRET_MIN_LENGTH;

/**
 * Vérifie un compte lu depuis un lien ou un QR code avant de le proposer à
 * l'enregistrement : un paramètre non pris en charge ferait échouer la
 * génération du code une fois le compte enregistré.
 */
export const isValidTotpAccount = (account: TotpAccount): boolean =>
  isValidTotpSecret(account.secret) &&
  SUPPORTED_ALGORITHMS.includes(account.algorithm.toUpperCase()) &&
  Number.isInteger(account.digits) &&
  account.digits >= 6 &&
  account.digits <= 8 &&
  Number.isInteger(account.period) &&
  account.period > 0;
