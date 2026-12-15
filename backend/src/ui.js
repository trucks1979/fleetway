import ADMIN_HTML from "./admin.html";
import ADMIN_BODY from "./admin.client.txt";
import ADMIN_CSS from "./admin.css.txt";
import SETPW_HTML from "./setpw.html";
import SETPW_JS from "./setpw.client.txt";
import STD from "./std.json";

const ADMIN_JS = "var STD=" + JSON.stringify(STD).replace(/</g, "\\u003c") + ";\n" + ADMIN_BODY;
export { ADMIN_HTML, ADMIN_JS, ADMIN_CSS, SETPW_HTML, SETPW_JS };
