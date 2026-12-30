//   node assets/models/golden-pickaxe/preview/server.mjs      then open the printed address
import { page, serve } from "../../../environments/first-room/preview/server.mjs";
console.log((await serve(5192)).url + page.replace("environments/first-room", "models/golden-pickaxe"));
