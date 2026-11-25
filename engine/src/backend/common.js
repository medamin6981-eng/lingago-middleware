// Éléments partagés par les deux backends (faux et SAFINUM).

export class BackendError extends Error {
  /**
   * @param {string} code  Code stable de l'API SAFINUM : INSUFFICIENT_FUNDS, UNKNOWN_BENEFICIARY,
   *   LIMIT_EXCEEDED, INVALID_AMOUNT, UNKNOWN_BILLER, TX_NOT_FOUND, TX_NOT_PENDING, UNAUTHORIZED,
   *   UNKNOWN_ACCOUNT, INVALID_REQUEST, TIMEOUT, UNAVAILABLE
   */
  constructor(code, message, details = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

/** 677000001, +237 677 000 001 et 237677000001 → « 237677000001 ». */
export function normalizePhone(value) {
  const digits = String(value ?? "").replace(/\D/gu, "");
  if (digits.length === 9 && /^[62]/u.test(digits)) return `237${digits}`;
  if (digits.length === 12 && digits.startsWith("237")) return digits;
  return digits;
}

/** Affichage lisible : « 677 12 34 56 » (sans l'indicatif). */
export function displayPhone(value) {
  const n = normalizePhone(value);
  const local = n.startsWith("237") ? n.slice(3) : n;
  return local.length === 9 ? `${local[0]}${local.slice(1, 3)} ${local.slice(3, 5)} ${local.slice(5, 7)} ${local.slice(7)}` : local;
}

/** Opérateur probable d'après le préfixe (crédit téléphonique). À confirmer par l'API /billers. */
export function operatorFromPhone(value) {
  const local = normalizePhone(value).slice(3);
  if (/^2/u.test(local) || /^62/u.test(local)) return "CAMTEL";
  if (/^(69|655|656|657|658|659|686|687|688|689)/u.test(local)) return "ORANGE";
  if (/^(67|650|651|652|653|654|680|681|682|683|684)/u.test(local)) return "MTN";
  return null;
}

/** Grille publiée par SAFINUM (transfert et retrait). */
export function transferFee(amount) {
  if (amount <= 5000) return 50;
  if (amount <= 25000) return 150;
  if (amount <= 100000) return 400;
  return Math.round(amount * 0.01);
}

export const FEE_RULES = {
  transfer: transferFee,
  withdrawal: transferFee,
  airtime: () => 0,
  bill: () => 100
};

export const LIMITS = { min: 1, max: 500000 };
