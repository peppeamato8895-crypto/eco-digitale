#!/usr/bin/env python3
"""Crea gli MP3 del podcast a partire da podcast.json.

Per ogni episodio produce:
  audio/<id>.mp3   l'audio completo (mono, 64 kbit/s)
  audio/<id>.json  i tempi di inizio di ogni battuta, usati dall'app per
                   capitoli, testo evidenziato e "ascolta da qui"

Un episodio viene rigenerato solo se il suo testo o le voci sono cambiati.
Lo esegue in automatico GitHub (vedi .github/workflows/pubblica.yml).

Uso locale:  python tools/genera_audio.py            (sintesi con Piper)
             python tools/genera_audio.py --prova    (toni al posto della voce:
                                                       serve solo a provare lo script)
"""
import argparse
import hashlib
import json
import math
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent
RATE = 22050               # campionamento dell'audio finale
PAUSA_BATTUTA = 0.45       # secondi di silenzio tra una battuta e l'altra
PAUSA_CAPITOLO = 1.1       # secondi di silenzio quando cambia capitolo

# Voci Piper (https://huggingface.co/rhasspy/piper-voices, cartella it/it_IT).
# "S" = Sara, "M" = Marco. Per usare la stessa voce per entrambi, metti
# "it_IT-paola-medium" anche su "M". length_scale > 1 rallenta, < 1 accelera.
VOCI = {
    "S": {"modello": "it_IT-paola-medium", "length_scale": 1.0},
    "M": {"modello": "it_IT-riccardo-x_low", "length_scale": 1.0},
}


def impronta(ep):
    dati = json.dumps({"r": ep["r"], "voci": VOCI, "rate": RATE,
                       "p": [PAUSA_BATTUTA, PAUSA_CAPITOLO]},
                      ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(dati.encode("utf-8")).hexdigest()[:16]


def silenzio(sec):
    return b"\x00\x00" * int(round(sec * RATE))


def in_pcm(wav_path):
    """Converte un wav qualsiasi in PCM 16 bit mono a RATE Hz."""
    out = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(wav_path), "-ac", "1", "-ar", str(RATE),
         "-f", "s16le", "-"], check=True, capture_output=True)
    return out.stdout


class SintesiPiper:
    def __init__(self, cartella_voci):
        from piper_tts import PiperVoice, SynthesisConfig  # noqa: import tardivo
        self.cfg = SynthesisConfig
        self.voci = {}
        for k, v in VOCI.items():
            onnx = Path(cartella_voci) / (v["modello"] + ".onnx")
            if not onnx.exists():
                sys.exit(f"Voce mancante: {onnx}. Scaricala con "
                         f"python -m piper_tts.download_voices {v['modello']} --download-dir {cartella_voci}")
            self.voci[k] = PiperVoice.load(str(onnx))

    def battuta(self, chi, testo, tmp):
        p = Path(tmp) / "b.wav"
        with wave.open(str(p), "wb") as wf:
            self.voci[chi].synthesize_wav(
                testo, wf, syn_config=self.cfg(length_scale=VOCI[chi]["length_scale"]))
        return in_pcm(p)


class SintesiProva:
    """Toni al posto della voce, con durata proporzionale al testo."""

    def battuta(self, chi, testo, tmp):
        sec = max(0.6, len(testo.split()) / 2.6)
        f = 330 if chi == "S" else 220
        periodo = b"".join(struct.pack("<h", int(3000 * math.sin(2 * math.pi * f * i / RATE)))
                           for i in range(RATE // 10 * 10 // 10))
        n = int(sec * RATE)
        return (periodo * (n // len(periodo) * 2 + 2))[: n * 2]


def genera_episodio(ep, motore, cartella_audio):
    pcm = bytearray()
    tempi = []
    prec_cap = None
    with tempfile.TemporaryDirectory() as tmp:
        for i, (chi, cap, testo) in enumerate(ep["r"]):
            if i:
                pcm += silenzio(PAUSA_CAPITOLO if cap != prec_cap else PAUSA_BATTUTA)
            tempi.append(round(len(pcm) / 2 / RATE, 2))
            pcm += motore.battuta(chi, testo, tmp)
            prec_cap = cap
            print(f"  {ep['id']} battuta {i + 1}/{len(ep['r'])}", flush=True)
        pcm += silenzio(1.0)
        raw = Path(tmp) / "ep.raw"
        raw.write_bytes(bytes(pcm))
        mp3 = cartella_audio / f"{ep['id']}.mp3"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", "1",
             "-i", str(raw), "-codec:a", "libmp3lame", "-b:a", "64k",
             "-metadata", f"title={ep['mod']} - {ep['titolo']}",
             "-metadata", "artist=Podcast Economia digitale",
             "-metadata", "album=Economia della trasformazione digitale e dell'IA",
             str(mp3)], check=True)
    durata = round(len(pcm) / 2 / RATE, 2)
    info = {"id": ep["id"], "impronta": impronta(ep), "durata": durata, "t": tempi,
            "byte": mp3.stat().st_size}
    (cartella_audio / f"{ep['id']}.json").write_text(json.dumps(info), encoding="utf-8")
    print(f"{ep['id']}: {durata / 60:.1f} minuti, {mp3.stat().st_size / 1e6:.1f} MB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--voci", default=str(RADICE / "voci"), help="cartella dei modelli Piper")
    ap.add_argument("--prova", action="store_true", help="usa toni invece della voce")
    ap.add_argument("--tutti", action="store_true", help="rigenera anche gli episodi invariati")
    a = ap.parse_args()

    podcast = json.loads((RADICE / "podcast.json").read_text(encoding="utf-8"))
    cartella_audio = RADICE / "audio"
    cartella_audio.mkdir(exist_ok=True)

    da_fare = []
    for ep in podcast["episodi"]:
        info = cartella_audio / f"{ep['id']}.json"
        mp3 = cartella_audio / f"{ep['id']}.mp3"
        if not a.tutti and info.exists() and mp3.exists():
            try:
                if json.loads(info.read_text(encoding="utf-8")).get("impronta") == impronta(ep):
                    print(f"{ep['id']}: già aggiornato")
                    continue
            except ValueError:
                pass
        da_fare.append(ep)

    if not da_fare:
        print("Nessun episodio da rigenerare.")
        return
    motore = SintesiProva() if a.prova else SintesiPiper(a.voci)
    for ep in da_fare:
        genera_episodio(ep, motore, cartella_audio)


if __name__ == "__main__":
    main()
