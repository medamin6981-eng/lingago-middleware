// Importe les enregistrements du linguiste dans voix/<langue>/<clé>.wav, prêts pour le moteur.
//
//   npm run voix:convertir -- ~/Téléchargements/enregistrements        (dossier)
//   npm run voix:convertir -- ~/Téléchargements/voix-linguiste.zip     (archive zip)
//   npm run voix:convertir -- <dossier ou zip> fr                      (autre langue)
//
// Nom de chaque fichier, au choix :
//   - la clé du script d'enregistrement : menu.title.m4a
//   - le numéro de la ligne du script   : 1.m4a, 01 - menu.m4a, phrase 1.mp3
// Traitement : silences de début et de fin retirés, volume harmonisé (−18 LUFS) pour ne pas
// trancher avec la voix de synthèse, conversion au format de Piper (WAV 22 050 Hz, mono, 16 bits).
// Le moteur prend les nouveaux fichiers en compte tout seul, sans redémarrage.

import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";

const [source, lang = "ha"] = process.argv.slice(2);
if (!source || !existsSync(source)) {
  console.error("Usage : npm run voix:convertir -- <dossier ou fichier .zip> [langue]");
  process.exit(1);
}
if (spawnSync("ffmpeg", ["-version"]).status !== 0) {
  console.error("ffmpeg manquant : sudo apt install -y ffmpeg");
  process.exit(1);
}

const root = new URL("..", import.meta.url).pathname;
const dest = join(root, "voix", lang);
mkdirSync(dest, { recursive: true });

// Script d'enregistrement : numéro de ligne → clé
const csvFile = join(root, "voix", `script-enregistrement-${lang}.csv`);
const byOrder = new Map();
const keys = new Set();
if (existsSync(csvFile)) {
  for (const line of readFileSync(csvFile, "utf8").replace(/^﻿/u, "").split("\n").slice(1)) {
    const cells = line.split(";").map((c) => c.replace(/^"|"$/gu, ""));
    const key = basename(cells[1] ?? "", ".wav");
    if (key) {
      byOrder.set(Number(cells[0]), key);
      keys.add(key);
    }
  }
}

// Dossier ou zip
let folder = source;
if (statSync(source).isFile()) {
  folder = mkdtempSync(join(tmpdir(), "voix-"));
  execFileSync("unzip", ["-q", "-o", source, "-d", folder]);
}
const AUDIO = new Set([".wav", ".m4a", ".mp3", ".ogg", ".opus", ".aac", ".webm", ".3gp", ".amr", ".flac"]);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".") || name === "__MACOSX") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (AUDIO.has(extname(name).toLowerCase())) files.push(p);
  }
})(folder);

function keyFor(file) {
  const base = basename(file, extname(file)).trim();
  const lower = base.toLowerCase();
  if (keys.has(base) || (!keys.size && /^[\w.-]+$/u.test(base))) return base;
  const exact = [...keys].find((k) => k.toLowerCase() === lower);
  if (exact) return exact;
  const num = lower.match(/^(?:phrase|ligne|n°|no|#)?\s*0*(\d{1,3})(?!\d)/u);
  if (num && byOrder.has(Number(num[1]))) return byOrder.get(Number(num[1]));
  return [...keys].sort((a, b) => b.length - a.length).find((k) => lower.includes(k.toLowerCase())) ?? null;
}

const done = [];
const unmatched = [];
const failed = [];
for (const file of files.sort()) {
  const key = keyFor(file);
  if (!key) {
    // Nom muet (ex. « WhatsApp Audio … ») : mis en attente, à attribuer à l'oreille sur /voix
    mkdirSync(join(root, "voix", "_inbox"), { recursive: true });
    copyFileSync(file, join(root, "voix", "_inbox", basename(file)));
    unmatched.push(basename(file));
    continue;
  }
  const out = join(dest, `${key}.wav`);
  const r = spawnSync("ffmpeg", [
    "-loglevel", "error", "-y", "-i", file,
    "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-18:TP=-1.5:LRA=11,apad=pad_dur=0.08",
    "-ar", "22050", "-ac", "1", "-sample_fmt", "s16", out
  ]);
  if (r.status === 0 && existsSync(out) && statSync(out).size > 2000) done.push(key);
  else failed.push(`${basename(file)} (${String(r.stderr).trim().split("\n").pop() || "fichier vide"})`);
}

console.log(`✔ ${done.length} enregistrement(s) importé(s) dans voix/${lang}/`);
for (const k of done) console.log(`   ${k}`);
if (unmatched.length) {
  console.log(`\n♪ ${unmatched.length} fichier(s) dont le nom ne dit pas la phrase (ex. notes vocales WhatsApp) : mis en attente.`);
  console.log("  → Moteur lancé (npm start), ouvrez http://localhost:3000/voix pour les écouter et les attribuer.");
}
if (failed.length) console.log(`✘ ${failed.length} fichier(s) illisible(s) :\n   ${failed.join("\n   ")}`);
const missing = [...keys].filter((k) => !existsSync(join(dest, `${k}.wav`)));
if (keys.size) console.log(`Couverture : ${keys.size - missing.length}/${keys.size} phrases du script.${missing.length ? " Manquantes en priorité : " + missing.slice(0, 5).join(", ") : ""}`);
