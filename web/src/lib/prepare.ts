import type { Song } from "./api";

export const prepares = () => localStorage.getItem("prepare") !== "no";
export const setPrepares = (on: boolean) => localStorage.setItem("prepare", on ? "yes" : "no");

/** A whole concert would keep the computer busy for an hour, so long files wait until the user asks. */
const LONGEST = 15 * 60;
export const shouldPrepare = (song: Song) => prepares() && song.status === "added" && song.duration <= LONGEST;
