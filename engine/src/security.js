// Règles de sécurité du serveur (audit du 27/11).
//
// 1. Cloisonnement : par le tunnel public (ngrok), seules les routes nécessaires à la
//    passerelle SAFINUM et à la voix sont joignables. Les routes de diagnostic (traces,
//    journal de la passerelle, page de démo, remise à zéro des sessions) contiennent des
//    numéros et des soldes : elles restent réservées à l'ordinateur de l'équipe.
//    (EXPOSE_DEBUG=1 dans .env pour les rouvrir volontairement.)
// 2. Confidentialité des journaux : les numéros sont masqués dans le terminal.

const PUBLIC_ROUTES = [/^\/middleware(\/|$)/u, /^\/v1\/tts(\/health)?$/u, /^\/v1\/health$/u, /^\/ivr-audio\/[a-f0-9]{16}\.mp3$/u];

/** La requête arrive-t-elle par un tunnel (ngrok, cloudflared) plutôt qu'en local ? */
export function isFromTunnel(headers = {}) {
  return Boolean(headers["x-forwarded-for"] || headers["x-forwarded-host"] || headers["cf-connecting-ip"]);
}

/** Route autorisée pour cette requête ? */
export function isAllowed(pathname, headers, exposeDebug = process.env.EXPOSE_DEBUG === "1") {
  if (exposeDebug || !isFromTunnel(headers)) return true;
  return PUBLIC_ROUTES.some((re) => re.test(pathname));
}

/** 237659848914 → 2376•••••914 (assez pour s'y retrouver, pas assez pour réutiliser). */
export function maskPhone(phone) {
  const d = String(phone ?? "").replace(/\D/gu, "");
  if (d.length < 7) return phone ? "•••" : "?";
  return `${d.slice(0, 4)}${"•".repeat(d.length - 7)}${d.slice(-3)}`;
}

/** En-têtes de sécurité ajoutés à toutes les réponses. */
export const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store"
};
