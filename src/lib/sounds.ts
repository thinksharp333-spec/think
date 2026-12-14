"use client";

import { Howl } from "howler";

const sounds = {
    success: new Howl({
        src: ["/sounds/success.wav"],
        format: ["wav"],
        volume: 0.4,
    }),


    login: new Howl({
        src: ["/sounds/login.wav"],
        format: ["wav"],
        volume: 0.4,
    }),

    logout: new Howl({
        src: ["/sounds/logout.wav"],
        format: ["wav"],
        volume: 0.4,
    }),

    error: new Howl({
        src: ["/sounds/error.wav"],
        format: ["wav"],
        volume: 0.4,
    }),
};

export function playSound(type: keyof typeof sounds) {
    try {
        sounds[type].play();
    } catch (error) {
        console.warn("Sound playback failed:", error);
    }
}