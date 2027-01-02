// Headless Chromium with the stage of this folder. The helper of the first room does the work.
import { open as first } from "../../../environments/first-room/preview/browser.mjs";
export const open = (file = "stage.js") => first("../../../models/ice-boss/preview/" + file);
