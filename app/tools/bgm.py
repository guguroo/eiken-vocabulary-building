#!/usr/bin/env python3
"""BGM を作る（曲はこのアプリのために書いたもの。素材の曲は使っていない）。

    python3 app/tools/bgm.py            全曲を app/bgm/*.mp3 に書き出す
    python3 app/tools/bgm.py home nature 名前を指定した曲だけ

必要なもの: fluidsynth、FluidR3_GM.sf2（MIT License、apt の fluid-soundfont-gm）、ffmpeg、pip の mido・numpy。
書き出したあと、リポジトリのルートで node app/tools/build.mjs を実行する。

つなぎ目：曲を2回くり返して鳴らし、前の周の余韻が入った2回目だけを使う。終わりを頭へなめらかにつなぎ、
前後に0.3秒ずつ続きを足して書き出す。その中の「ちょうど1周ぶん」をくり返せば、どこから始めても途切れない
（mp3 の前後に入る無音の影響も受けない）。
1周の長さ（秒）は tracks.json に書き、js/bgm.js が読む。
"""
import json
import random
import subprocess
import sys
import tempfile
from pathlib import Path

import mido
import numpy as np

OUT = Path(__file__).resolve().parent.parent / 'bgm'
SF2 = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
RATE = 44100
PAD = 0.6          # 1周の前後に足す長さ（秒）の合計
FADE = 0.04        # つなぎ目をならす長さ（秒）
LOUD = -20.0       # 曲の大きさをそろえる目標（LUFS）
TPB = 480

NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
CHORD = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'M7': (0, 4, 7, 11),
         '6': (0, 4, 7, 9), 'add9': (0, 4, 7, 14), 'sus4': (0, 5, 7), 'm6': (0, 3, 7, 9)}


def pc(name):
    return (NOTE[name[0]] + name.count('#') - name[1:].count('b')) % 12


def pitch(name):
    return 12 * (int(name[-1]) + 1) + NOTE[name[0]] + name.count('#') - name[1:].count('b')


def chord(sym):
    """'G7/B' → (低音の音名番号, 構成音の番号)"""
    body, _, bass = sym.partition('/')
    n = 2 if len(body) > 1 and body[1] in '#b' else 1
    root = pc(body[:n])
    return (pc(bass) if bass else root), [(root + i) % 12 for i in CHORD[body[n:]]]


def near(p, center):
    """音名番号 p を、center にいちばん近い高さにする"""
    return center + (p - center + 6) % 12 - 6


class Song:
    def __init__(self, bpm, beats, bars, swing=0.0, seed=1):
        self.bpm, self.beats, self.swing = bpm, beats, swing
        # 小節ごとの和音。'C,G7' は小節を半分ずつ
        self.bars = [b.split(',') for b in ' '.join(bars).split()]
        self.notes = []       # (チャンネル, 拍, 長さ, 高さ, 強さ)
        self.prog = {}        # チャンネル → (音色, 音量, 左右, 残響)
        self.rnd = random.Random(seed)

    @property
    def length(self):
        return len(self.bars) * self.beats

    def inst(self, ch, prog, vol=90, pan=64, rev=50):
        self.prog[ch] = (prog, vol, pan, rev)

    def add(self, ch, at, dur, p, vel):
        if self.swing and abs(at % 1 - 0.5) < 0.01:     # 裏の拍を少し後ろへ
            at += self.swing
            dur = max(0.15, dur - self.swing)
        at += self.rnd.uniform(0, 0.012)
        self.notes.append((ch, at, dur, p, max(1, min(127, int(vel + self.rnd.uniform(-5, 5))))))

    def chords(self):
        for i, syms in enumerate(self.bars):
            w = self.beats / len(syms)
            for j, s in enumerate(syms):
                yield i, i * self.beats + j * w, w, *chord(s)

    def melody(self, ch, first, text, vel=84, legato=0.95, shift=0):
        """'E5 1.5 G5 .5 | - 2 ...' を first 小節目から。1小節の長さが合わなければ止める"""
        for k, bar in enumerate(text.split('|')):
            at = (first + k) * self.beats
            t = bar.split()
            total = 0
            for name, d in zip(t[::2], t[1::2]):
                d = float(d)
                if name != '-':
                    accent = 6 if total % 2 == 0 else 0
                    self.add(ch, at + total, d * legato, pitch(name) + shift, vel + accent)
                total += d
            assert abs(total - self.beats) < 0.01, f'{first + k}小節目が {total} 拍: {bar}'

    def pad(self, ch, center, vel=50, bars=None):
        for i, at, w, _, pcs in self.chords():
            if bars is None or i in bars:
                for p in pcs[:4]:
                    self.add(ch, at, w * 0.98, near(p, center), vel)

    def arp(self, ch, center, pattern, vel=60, step=0.5, ring=1.6, bars=None):
        """pattern は和音の下からの番号（None は休み）。4以上は1オクターブ上"""
        for i, at, w, _, pcs in self.chords():
            if bars is not None and i not in bars:
                continue
            v = sorted(near(p, center) for p in pcs)
            for k in range(int(w / step)):
                n = pattern[k % len(pattern)]
                if n is not None:
                    self.add(ch, at + k * step, ring * step, v[n % len(v)] + 12 * (n // len(v)), vel + (5 if k == 0 else 0))

    def bass(self, ch, center, hits, vel=78, bars=None):
        """hits は (拍, 長さ, 何度ずらすか 0=根音 5=5度 8=オクターブ)"""
        for i, at, w, b, pcs in self.chords():
            if bars is not None and i not in bars:
                continue
            low = near(b, center)
            fifth = low + 7 if (b + 7) % 12 in pcs else low
            for t, d, k in hits:
                if t < w:
                    self.add(ch, at + t, d, {0: low, 5: fifth, 8: low + 12}[k], vel)

    def strum(self, ch, center, hits, vel=55, bars=None):
        for i, at, w, _, pcs in self.chords():
            if bars is not None and i not in bars:
                continue
            for t, d in hits:
                if t < w:
                    for k, p in enumerate(sorted(near(p, center) for p in pcs)):
                        self.add(ch, at + t + k * 0.015, d, p, vel)

    def drum(self, hits, bars=None):
        """hits は (拍, 楽器番号, 強さ)"""
        for i in range(len(self.bars)):
            if bars is None or i in bars:
                for t, p, v in hits:
                    self.add(9, i * self.beats + t, 0.2, p, v)

    def midi(self, path, laps):
        mid = mido.MidiFile(ticks_per_beat=TPB)
        tr = mido.MidiTrack()
        mid.tracks.append(tr)
        ev = [(0, 0, mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(self.bpm)))]
        for ch, (prog, vol, pan, rev) in self.prog.items():
            ev.append((0, 1, mido.Message('program_change', channel=ch, program=prog)))
            for c, v in ((7, vol), (10, pan), (91, rev), (93, 0)):
                ev.append((0, 1, mido.Message('control_change', channel=ch, control=c, value=v)))
        for lap in range(laps):
            for ch, at, dur, p, vel in self.notes:
                a = round((at + lap * self.length) * TPB)
                ev.append((a, 3, mido.Message('note_on', channel=ch, note=p, velocity=vel)))
                ev.append((a + max(20, round(dur * TPB)), 2, mido.Message('note_off', channel=ch, note=p)))
        ev.sort(key=lambda e: (e[0], e[1]))
        now = 0
        for t, _, m in ev:
            tr.append(m.copy(time=t - now))
            now = t
        mid.save(path)


# 音色（General MIDI の番号）
PIANO, CELESTA, GLOCK, MUSICBOX, VIBES, MARIMBA, NYLON, UPBASS, PIZZ, HARP, STRINGS, CLARINET, FLUTE, RECORDER, OCARINA, ACCORDION = \
    0, 8, 9, 10, 11, 12, 24, 32, 45, 46, 48, 71, 73, 74, 79, 21
KICK, STICK, SHAKER, CABASA, BLOCK_H, BLOCK_L, TRIANGLE, TAMB = 36, 37, 70, 69, 76, 77, 81, 54


def home():
    """ホーム・ずかん：のんびりした島の朝"""
    a = 'C G/B Am7 Em7 FM7 C/E Dm7 G7'
    s = Song(92, 4, [a, 'C G/B Am7 Em7 FM7 G7 C C', 'FM7 G Em7 Am7 Dm7 G7 C,Am7 Dm7,G7'])
    s.inst(0, NYLON, 92, 50); s.inst(1, UPBASS, 92); s.inst(2, OCARINA, 80, 70, 70); s.inst(3, GLOCK, 58, 84, 80); s.inst(4, STRINGS, 40, 64, 80)
    s.inst(9, 0, 62)
    s.arp(0, 60, [0, 2, 4, 2, 3, 2, 4, 2], 58)
    s.bass(1, 40, [(0, 1.8, 0), (2, 1.6, 5)], 74)
    s.pad(4, 62, 46, range(16, 24))
    s.drum([(0, SHAKER, 42), (1, SHAKER, 58), (2, SHAKER, 42), (3, SHAKER, 58), (3.5, SHAKER, 34)], range(8, 24))
    s.melody(2, 0, 'E5 1.5 G5 .5 C6 1 G5 1 | D5 1.5 G5 .5 B5 2 | C6 1 B5 .5 A5 .5 G5 1 E5 1 | G5 3 - 1 |'
                   'A5 1.5 G5 .5 F5 1 A5 1 | G5 1.5 E5 .5 C5 2 | D5 1 F5 1 A5 1 F5 1 | G5 3 - 1')
    s.melody(2, 8, 'E5 1.5 G5 .5 C6 1 G5 1 | D5 1.5 G5 .5 B5 2 | C6 1 B5 .5 A5 .5 G5 1 E5 1 | G5 3 - 1 |'
                   'A5 1.5 G5 .5 F5 1 A5 1 | B5 1 A5 .5 G5 .5 F5 1 D5 1 | C5 3 - 1 | - 4')
    s.melody(3, 14, '- 1 E6 .5 G6 .5 C7 2 | - 4', 60)
    s.melody(2, 16, 'A5 1 C6 1 A5 1.5 F5 .5 | G5 1 B5 1 G5 2 | G5 1 E5 1 G5 1.5 B5 .5 | A5 3 - 1 |'
                    'F5 1 A5 1 D5 1.5 F5 .5 | G5 1 F5 .5 D5 .5 B4 2 | C5 1 E5 1 A5 1 G5 1 | F5 1.5 D5 .5 - 2', 78)
    s.melody(3, 16, '- 3 C6 .5 E6 .5 | - 4 | - 3 B5 .5 D6 .5 | - 2 C6 .5 E6 .5 A6 1 | - 4 | - 4 | - 4 | - 2 B5 .5 D6 .5 G6 1', 56)
    return s


def nature():
    """しぜん・あそび：はらっぱのさんぽ。木琴とリコーダー"""
    s = Song(108, 4, ['G G C G Em7 C Am7 D7', 'G G C G Em7 C D7 G', 'C D Bm7 Em7 C D7 G G', 'C G/B Am7 D7'], seed=2)
    s.inst(0, MARIMBA, 88, 48, 45); s.inst(1, PIZZ, 96, 64, 40); s.inst(2, RECORDER, 66, 72, 65); s.inst(3, GLOCK, 52, 86, 80)
    s.inst(9, 0, 60)
    s.arp(0, 62, [0, None, 2, 1, None, 2, 1, None], 62, ring=1.2)
    s.bass(1, 43, [(0, 0.8, 0), (2, 0.8, 5), (3, 0.6, 5)], 80)
    s.drum([(0, BLOCK_L, 34), (1.5, BLOCK_H, 30), (2, SHAKER, 40), (3, SHAKER, 52), (3.5, SHAKER, 32)])
    s.melody(2, 0, 'D5 .5 G5 .5 B5 1 A5 .5 G5 .5 D5 1 | - 4 | E5 .5 G5 .5 C6 1 B5 .5 A5 .5 G5 1 | - 4 |'
                   'G5 .5 B5 .5 E6 1 D6 .5 B5 .5 G5 1 | C6 1 B5 .5 A5 .5 G5 2 | A5 1 G5 .5 E5 .5 C5 2 | D5 3 - 1', 74, 0.85)
    s.melody(2, 8, 'D5 .5 G5 .5 B5 1 A5 .5 G5 .5 D5 1 | - 4 | E5 .5 G5 .5 C6 1 B5 .5 A5 .5 G5 1 | - 4 |'
                   'G5 .5 B5 .5 E6 1 D6 .5 B5 .5 G5 1 | C6 1 B5 .5 A5 .5 E5 2 | F#5 1 A5 1 C6 .5 B5 .5 A5 1 | G5 3 - 1', 74, 0.85)
    s.melody(3, 1, '- 2 B5 .5 D6 .5 G6 1 | - 4 | - 2 B5 .5 D6 .5 G6 1', 54)
    s.melody(3, 9, '- 2 B5 .5 D6 .5 G6 1 | - 4 | - 2 B5 .5 D6 .5 G6 1', 54)
    s.melody(0, 16, 'E5 1 G5 1 C6 2 | D5 1 F#5 1 A5 2 | D5 1 F#5 1 B5 2 | G5 1 E5 1 B4 2 |'
                    'E5 1 G5 1 C6 1 E6 1 | D6 1 C6 1 A5 1 F#5 1 | G5 2 B5 1 D6 1 | G5 3 - 1', 76)
    s.melody(2, 24, 'G5 2 E5 2 | D5 2 G5 2 | A5 2 G5 1 E5 1 | F#5 3 - 1', 66)
    return s


def life():
    """くらし（家・ごはん・なかま・げんき）：はずむピアノとクラリネット"""
    s = Song(104, 4, ['F Dm7 Gm7 C7 F Dm7 Gm7,C7 F', 'Bb C7 Am7 Dm7 Gm7 C7 F F', 'F Dm7 Gm7 C7 Bb Bbm6 F/C,C7 F'], swing=0.14, seed=3)
    s.inst(0, PIANO, 74, 52, 40); s.inst(1, UPBASS, 100, 64, 30); s.inst(2, CLARINET, 70, 74, 60); s.inst(3, VIBES, 66, 40, 60)
    s.inst(9, 40, 56)       # ブラシのドラム
    s.strum(0, 60, [(1, 0.45), (3, 0.45), (3.5, 0.3)], 52)
    s.bass(1, 40, [(0, 0.9, 0), (1, 0.8, 5), (2, 0.9, 8), (3, 0.8, 5)], 74)
    s.drum([(0, KICK, 40), (1, STICK, 30), (2, KICK, 34), (3, STICK, 32), (1.5, SHAKER, 26), (3.5, SHAKER, 30)])
    s.melody(2, 0, 'C5 .5 F5 .5 A5 1 - .5 G5 .5 F5 1 | A5 1.5 F5 .5 D5 2 | - 4 | - 1 E5 .5 G5 .5 Bb5 1 G5 1 |'
                   'A5 .5 G5 .5 F5 1 - .5 C5 .5 F5 1 | F5 1.5 D5 .5 A4 2 | Bb4 1 D5 1 E5 1 G5 1 | F5 3 - 1', 72, 0.88)
    s.melody(3, 2, '- 1 D5 .5 F5 .5 Bb5 .5 A5 .5 G5 1 | - 4', 60)
    s.melody(3, 8, 'D5 1 F5 1 Bb5 1.5 A5 .5 | G5 2 E5 2 | E5 1 G5 1 C6 1.5 A5 .5 | F5 3 - 1 |'
                   'D5 1 F5 1 A5 1.5 G5 .5 | E5 1 G5 1 Bb5 2 | A5 .5 C6 .5 F5 1 - 2 | - 4', 66)
    s.melody(2, 16, 'C5 .5 F5 .5 A5 1 - .5 G5 .5 F5 1 | A5 1.5 F5 .5 D5 2 | - 4 | - 1 E5 .5 G5 .5 Bb5 1 G5 1 |'
                    'F5 1 D5 1 F5 1 Bb5 1 | Db5 1 F5 1 G5 2 | A5 1 F5 1 E5 1 G5 1 | F5 3 - 1', 72, 0.88)
    s.melody(3, 18, '- 1 D5 .5 F5 .5 Bb5 .5 A5 .5 G5 1 | - 4', 60)
    return s


def town():
    """まち・たび・しごと・みんな：列車でおでかけ。ギターとアコーディオン"""
    s = Song(116, 4, ['D D G A7 D Bm7 Em7 A7', 'D D G A7 Bm7 G A7 D', 'G A F#m7 Bm7 G A7 D D', 'G D/F# Em7 A7'], seed=4)
    s.inst(0, NYLON, 90, 46, 40); s.inst(1, UPBASS, 98, 64, 30); s.inst(2, ACCORDION, 46, 74, 55); s.inst(3, GLOCK, 54, 84, 75); s.inst(4, FLUTE, 68, 66, 65)
    s.inst(9, 0, 58)
    s.strum(0, 62, [(0.5, 0.3), (1, 0.5), (1.5, 0.3), (2.5, 0.3), (3, 0.5), (3.5, 0.3)], 48)
    s.bass(1, 40, [(0, 0.9, 0), (2, 0.9, 5)], 80)
    s.drum([(0, KICK, 44), (2, KICK, 40), (0.5, CABASA, 28), (1, CABASA, 46), (1.5, CABASA, 28), (2.5, CABASA, 28), (3, CABASA, 46), (3.5, CABASA, 30)])
    s.melody(4, 0, 'A5 1 F#5 .5 A5 .5 D6 1 A5 1 | - 4 | B5 1 G5 .5 B5 .5 D6 1 B5 1 | A5 3 - 1 |'
                   'F#5 1 A5 1 D6 1 C#6 .5 D6 .5 | B5 2 F#5 2 | G5 1 B5 1 E5 1 G5 1 | A5 3 - 1', 72, 0.88)
    s.melody(4, 8, 'A5 1 F#5 .5 A5 .5 D6 1 A5 1 | - 4 | B5 1 G5 .5 B5 .5 D6 1 B5 1 | A5 3 - 1 |'
                   'B5 1 F#5 1 D5 2 | G5 1 B5 1 D6 1 B5 1 | A5 1 G5 1 E5 1 C#5 1 | D5 3 - 1', 72, 0.88)
    s.melody(3, 1, '- 2 F#6 .5 A6 .5 D6 1', 54); s.melody(3, 9, '- 2 F#6 .5 A6 .5 D6 1', 54)
    s.melody(2, 16, 'B4 2 D5 2 | C#5 2 E5 2 | E5 2 C#5 2 | D5 3 - 1 | G5 2 D5 2 | E5 1 C#5 1 G4 2 | F#4 2 A4 2 | D5 3 - 1', 78)
    s.melody(4, 24, 'D6 1.5 B5 .5 G5 2 | A5 1.5 F#5 .5 D5 2 | E5 1 G5 1 B5 1 G5 1 | A5 3 - 1', 70)
    return s


def magic():
    """まなび・ふしぎ・ことば：星空の図書館。3拍子のチェレスタとハープ"""
    a = 'Am7 Am7 FM7 FM7 C C G G'
    s = Song(104, 3, [a, 'Am7 Am7 FM7 FM7 Dm7 G7 C C', 'FM7 FM7 Em7 Em7 Dm7 Dm7 Em7 Em7', 'FM7 FM7 G G Dm7 Dm7 G Em7'], seed=5)
    s.inst(0, HARP, 88, 46, 75); s.inst(1, UPBASS, 78, 64, 45); s.inst(2, CELESTA, 92, 74, 80); s.inst(3, VIBES, 60, 40, 75); s.inst(4, STRINGS, 44, 64, 90)
    s.inst(9, 0, 46)
    s.arp(0, 60, [0, 1, 2, 4, 2, 1], 56, ring=2.2)
    s.bass(1, 41, [(0, 2.6, 0)], 66)
    s.pad(4, 60, 42)
    s.drum([(0, TRIANGLE, 34)], range(0, 32, 4))
    s.melody(2, 0, 'E5 1 A5 1 C6 1 | B5 2 G5 1 | A5 3 | - 3 | G5 1 C6 1 E6 1 | D6 2 C6 1 | B5 3 | - 3', 74)
    s.melody(2, 8, 'E5 1 A5 1 C6 1 | B5 2 G5 1 | A5 3 | - 3 | F5 1 A5 1 D6 1 | B5 2 G5 1 | C6 3 | - 3', 74)
    s.melody(3, 16, 'C5 2 E5 1 | A5 3 | B4 2 D5 1 | G5 3 | A4 2 D5 1 | F5 3 | G5 2 E5 1 | B4 3', 70)
    s.melody(2, 24, 'A5 1 C6 1 E6 1 | C6 3 | B5 1 D6 1 G6 1 | D6 3 | F5 1 A5 1 D6 1 | A5 3 | G5 1 B5 1 D6 1 | B5 3', 70)
    return s


def result():
    """けっか：1回だけ流す、やりきったあとの短い曲"""
    s = Song(112, 4, ['F G Em7 Am7 Dm7 G7 C C'], seed=6)
    s.inst(0, PIANO, 80, 54, 50); s.inst(1, UPBASS, 96); s.inst(2, FLUTE, 78, 70, 65); s.inst(3, GLOCK, 62, 84, 80); s.inst(4, STRINGS, 60, 64, 80)
    s.inst(9, 0, 58)
    body = range(0, 6)
    s.arp(0, 62, [0, 1, 2, 1, 3, 1, 2, 1], 62, bars=body)
    s.bass(1, 41, [(0, 0.9, 0), (1.5, 0.4, 0), (2, 0.9, 5), (3, 0.8, 8)], 78, body)
    s.pad(4, 64, 56, body)
    s.drum([(0, KICK, 46), (2, KICK, 42), (1, TAMB, 40), (3, TAMB, 44), (2.5, SHAKER, 30)], body)
    s.melody(2, 0, 'A5 1 C6 1 F6 1.5 E6 .5 | D6 2 B5 2 | G5 1 B5 1 E6 1.5 D6 .5 | C6 3 - 1 |'
                   'D6 1 C6 .5 A5 .5 F5 1 A5 1 | G5 1 A5 .5 B5 .5 D6 1 B5 1 | C6 3 - 1 | - 4', 80)
    for ch, notes, v in ((0, 'C4 E4 G4 C5', 70), (1, 'C2', 80), (4, 'C4 G4 E5', 56)):
        for n in notes.split():
            s.add(ch, 24, 4, pitch(n), v)
    s.melody(3, 6, 'G5 .5 C6 .5 E6 .5 G6 .5 C7 2 | - 4', 70)
    return s


TRACKS = {f.__name__: f for f in (home, nature, life, town, magic, result)}
ONCE = {'result'}


def make(name):
    song = TRACKS[name]()
    lap = song.length * 60 / song.bpm
    loop = name not in ONCE
    with tempfile.TemporaryDirectory() as d:
        song.midi(f'{d}/a.mid', 2 if loop else 1)
        subprocess.run(['fluidsynth', '-ni', '-q', '-g', '0.5', '-r', str(RATE), '-o', 'synth.reverb.room-size=0.6', '-o', 'synth.reverb.level=0.7',
                        '-F', f'{d}/a.wav', '-O', 's16', SF2, f'{d}/a.mid'], check=True, capture_output=True)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{d}/a.wav', '-ac', '1', '-f', 'f32le', '-'], check=True, capture_output=True).stdout
        x = np.frombuffer(raw, np.float32).astype(np.float64)
        if loop:
            n, w = round(lap * RATE), int(FADE * RATE)
            lap2 = x[n:2 * n].copy()
            k = np.linspace(0, 1, w)
            lap2[-w:] = lap2[-w:] * (1 - k) + x[n - w:n] * k      # 終わりを、頭の直前の音へなめらかにつなぐ
            pad = int(PAD / 2 * RATE)
            x = np.concatenate([lap2[-pad:], lap2, lap2[:pad]])
        else:
            x = x[:int((lap + 1) * RATE)].copy()
            n = int(1.5 * RATE)
            x[-n:] *= np.linspace(1, 0, n) ** 2
        x.astype(np.float32).tofile(f'{d}/b.raw')
        src = ['-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', f'{d}/b.raw']
        log = subprocess.run(['ffmpeg', '-nostats', *src, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
        lufs = float(log.rsplit('I:', 1)[1].split()[0])
        gain = 10 ** ((LOUD - lufs) / 20)
        peak = np.abs(x).max() * gain
        assert peak < 0.98, f'{name}: 音が割れる（{peak:.2f}）'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', *src, '-af', f'volume={gain}', '-ar', '32000', '-b:a', '80k',
                        '-map_metadata', '-1', str(OUT / f'{name}.mp3')], check=True)
    print(f'{name:7} 1周 {lap:5.1f}秒  もとの大きさ {lufs:.1f} LUFS  最大 {peak:.2f}  {(OUT / f"{name}.mp3").stat().st_size // 1024} KB', flush=True)
    return round(lap, 6) if loop else 0


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    f = OUT / 'tracks.json'
    laps = json.loads(f.read_text()) if f.exists() else {}
    for n in sys.argv[1:] or TRACKS:
        laps[n] = make(n)          # 1周の秒数。0 は1回だけ流す曲
    f.write_text(json.dumps(laps) + '\n')
