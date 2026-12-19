// 홈 화면의 인프라 그림을 public/art에 SVG로 만든다. 모든 좌표는 같은 등각 격자에서 계산한다.
// 실행: node scripts/build-decision-art.mjs
import { mkdir, writeFile } from "node:fs/promises"

const UNIT = 40
const COS = 0.8660254
const VIEW_BOX = "-392 -125 832 512"

const COLORS = {
  paper: ["#fffdf8", "#ddd5c6", "#cdc3b1"],
  navy: ["#3b5577", "#1b2f49", "#11213a"],
  blue: ["#8eaeff", "#2b5cf0", "#1b45c4"],
  green: ["#6cc196", "#23895a", "#186a43"],
  clay: ["#e6ab84", "#c4764a", "#a05b33"],
  sand: ["#f1e8d8", "#d5c7ac", "#c0b093"],
  steel: ["#dfe6ee", "#a9b7c8", "#8c9cb0"],
}
const RACK_FACE = { face: "#0b1728", slot: "#2a4260", bar: "#46617f", led: "#7be3ad" }
const GREEN_FACE = { face: "#0d3a26", slot: "#1d6444", bar: "#4f9d78", led: "#d8ffe9" }
const OLD_FACE = { face: "#5d3119", slot: "#8b5130", bar: "#c98e6b", led: "#ffe1cd" }
const DULL_FACE = { face: "#37312d", slot: "#5b534c", bar: "#857a70", led: "#e6a27a" }

const point = (x, y, z = 0) => [+((x - y) * COS * UNIT).toFixed(1), +(((x + y) / 2 - z) * UNIT).toFixed(1)]
const join = (points) => points.map((p) => point(...p).join(",")).join(" ")
const polygon = (points, fill) => '<polygon points="' + join(points) + '" fill="' + fill + '" stroke="' + fill + '" stroke-width=".7" stroke-linejoin="round"/>'
const left = (x0, x1, y, z0, z1, fill) => polygon([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], fill)
const right = (x, y0, y1, z0, z1, fill) => polygon([[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], fill)
const top = (x0, y0, x1, y1, z, fill) => polygon([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], fill)
const box = (x, y, z, w, d, h, [light, mid, dark]) =>
  left(x, x + w, y + d, z, z + h, mid) + right(x + w, y, y + d, z, z + h, dark) + top(x, y, x + w, y + d, z + h, light)

function rack(x, y, { color = COLORS.navy, face = RACK_FACE, height = 2.4, storageSlots = 0 } = {}) {
  let svg = box(x, y, 0, 1, 1, height, color) + left(x + 0.09, x + 0.91, y + 1, 0.12, height - 0.12, face.face)
  for (let i = 0; i < Math.round((height - 0.3) / 0.29); i += 1) {
    const z = 0.18 + i * 0.29
    const storage = i < storageSlots
    svg += left(x + 0.15, x + 0.85, y + 1, z, z + 0.21, storage ? "#3f6cf5" : face.slot)
    svg += left(x + 0.7, x + 0.78, y + 1, z + 0.07, z + 0.14, storage ? "#dbe6ff" : face.led)
    svg += left(x + 0.22, x + 0.5, y + 1, z + 0.085, z + 0.125, storage ? "#a9c0ff" : face.bar)
  }
  for (let i = 0; i < 4; i += 1) svg += right(x + 1, y + 0.2, y + 0.8, height - 0.4 - i * 0.13, height - 0.35 - i * 0.13, color[0])
  return svg
}

function disks(id, x, y, count, color, radius = 0.62) {
  const rx = +(radius * 1.2247 * UNIT).toFixed(1)
  const ry = +(radius * 0.7071 * UNIT).toFixed(1)
  let svg = '<defs><linearGradient id="' + id + '"><stop offset=".45" stop-color="' + color[1] + '"/><stop offset="1" stop-color="' + color[2] + '"/></linearGradient></defs>'
  for (let i = 0; i < count; i += 1) {
    const [cx, base] = point(x, y, i * 0.52)
    const lid = +(base - 0.42 * UNIT).toFixed(1)
    svg += '<path d="M' + (cx - rx).toFixed(1) + " " + lid + "V" + base + "A" + rx + " " + ry + " 0 0 0 " + (cx + rx).toFixed(1) + " " + base + "V" + lid + 'Z" fill="url(#' + id + ')"/>'
    svg += '<ellipse cx="' + cx + '" cy="' + lid + '" rx="' + rx + '" ry="' + ry + '" fill="' + color[0] + '"/>'
    svg += '<circle cx="' + (cx - radius * 22).toFixed(1) + '" cy="' + (base - 6.4 + radius * 21).toFixed(1) + '" r="2.4" fill="#fff" opacity=".85"/>'
  }
  return svg
}

function building(x, y, w, d, h, color, glass) {
  let svg = box(x, y, 0, w, d, h, color)
  for (let floor = 0; floor < 3; floor += 1) {
    const z = 0.16 + floor * 0.48
    for (let i = 0; i < 3; i += 1) {
      const a = x + 0.1 + (i * (w - 0.1)) / 3
      const b = y + 0.1 + (i * (d - 0.1)) / 3
      svg += left(a, a + 0.24, y + d, z, z + 0.28, glass) + right(x + w, b, b + 0.24, z, z + 0.28, glass)
    }
  }
  return svg
}

function firewall(x, y, w, d, h, color) {
  let svg = box(x, y, 0, w, d, h, color)
  const rows = Math.round(h / 0.24)
  for (let row = 0; row < rows; row += 1) {
    const z = (row * h) / rows
    svg += left(x, x + w, y + d, z + h / rows - 0.02, z + h / rows, color[0])
    for (let i = 0; i < w / 0.5; i += 1) {
      const a = x + i * 0.5 + (row % 2 ? 0.25 : 0)
      if (a > x + 0.02 && a < x + w - 0.02) svg += left(a, a + 0.02, y + d, z, z + h / rows, color[0])
    }
  }
  return svg
}

function networkSwitch(x, y, w, color) {
  let svg = box(x, y, 0, w, 0.7, 0.34, color)
  for (let i = 0; i < w / 0.22 - 1; i += 1) svg += left(x + 0.14 + i * 0.22, x + 0.26 + i * 0.22, y + 0.7, 0.09, 0.23, i % 3 ? "#22364f" : "#2b5cf0")
  return svg
}

const laptop = (x, y, color = COLORS.steel) =>
  left(x, x + 1.3, y, 0.06, 0.98, "#1b2f49") + left(x + 0.07, x + 1.23, y, 0.13, 0.91, "#dbe6ff") + left(x + 0.17, x + 0.8, y, 0.66, 0.74, "#2b5cf0") +
  left(x + 0.17, x + 1.02, y, 0.48, 0.54, "#9db5ee") + left(x + 0.17, x + 0.9, y, 0.34, 0.4, "#9db5ee") + box(x, y, 0, 1.3, 0.9, 0.07, color) + top(x + 0.14, y + 0.12, x + 1.16, y + 0.5, 0.07, "#8c9cb0")

function cloud(color = ["#ffffff", "#bfcde2"]) {
  const shape = "M-50 18a22 22 0 0 1 2-44 34 34 0 0 1 62-12 26 26 0 0 1 40 16 20 20 0 0 1 0 40z"
  const [x, y] = point(-3, 3.8, 1)
  let svg = '<g transform="translate(' + x + " " + y + ') scale(1.05)">'
  for (let i = 12; i > 0; i -= 2) svg += '<path d="' + shape + '" transform="translate(0 ' + i + ')" fill="' + color[1] + '"/>'
  return svg + '<path d="' + shape + '" fill="' + color[0] + '"/></g>'
}

const wire = (points, { color = "#2b5cf0", width = 4, dash = "" } = {}) =>
  '<path d="M' + points.map((p) => point(...p).join(" ")).join("L") + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linejoin="round" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + "/>"

function platform(x, y, w, d, color = COLORS.paper, grid = "#e9e2d4") {
  let svg = '<polygon points="' + join([[x + 0.25, y + 0.25, -0.62], [x + w + 0.45, y + 0.25, -0.62], [x + w + 0.45, y + d + 0.45, -0.62], [x + 0.25, y + d + 0.45, -0.62]]) + '" fill="#102033" opacity=".09"/>'
  svg += box(x, y, -0.3, w, d, 0.3, color)
  for (let i = 1; i < w; i += 1) svg += wire([[x + i, y], [x + i, y + d]], { color: grid, width: 1 })
  for (let i = 1; i < d; i += 1) svg += wire([[x, y + i], [x + w, y + i]], { color: grid, width: 1 })
  return svg
}

const HUB = [3.1, 6.2]
const RACKS = [1.1, 2.3, 3.5]

// 같은 자리에 겹쳐 놓는 조각. 환경 고르기에서 켜고 끈다.
const layers = {
  cloud: wire([[-2.4, 4.4], [-2.4, 6.2], HUB]) + cloud(),
  site: platform(0, 0, 7.4, 5.2),
  servers: RACKS.map((x) => rack(x, 0.9)).join(""),
  "servers-hci": RACKS.map((x) => rack(x, 0.9, { storageSlots: 3 })).join(""),
  storage: wire([[4.5, 1.4], [6, 1.4]]) + disks("storage", 6, 1.5, 3, COLORS.blue),
  core: RACKS.map((x) => wire([[x + 0.5, 2.9], [x + 0.5, 1.9]])).join("") + wire([HUB, [3.1, 3.4]]) + networkSwitch(1.5, 2.7, 2.9, COLORS.steel) + firewall(2.1, 4.25, 2, 0.32, 1, COLORS.green),
  "local-backup": disks("local-backup", 6, 4.2, 2, COLORS.green, 0.5),
  "old-server": wire([[6.1, 3.3], [6.1, 2.4], [4.6, 2.4]], { color: COLORS.clay[1], dash: "2 9" }) + rack(5.6, 3.3, { color: COLORS.clay, face: OLD_FACE, height: 1.5 }),
  branch: wire([[0.7, 7.6], [0.7, 6.2], HUB]) + platform(-0.6, 7.6, 2.6, 2.4) + building(0, 8.1, 1.4, 1.3, 1.6, COLORS.sand, "#8fb0d8"),
  remote: wire([[5.4, 7.4], [5.4, 6.2], HUB]) + platform(4.5, 7.4, 2.2, 1.9) + laptop(4.95, 7.95),
  "recovery-site": wire([[7.4, 2.2], [9.6, 2.2]], { color: COLORS.green[1], dash: "2 9" }) + platform(9.6, 0.8, 3.4, 3.4) + rack(10, 1.1, { color: COLORS.green, face: GREEN_FACE, height: 1.9 }) + disks("recovery-site", 12, 2.6, 2, COLORS.green, 0.58),
}

function tangled(from, bend1, bend2, to) {
  const [a, b, c, d] = [from, bend1, bend2, to].map((p) => point(...p).join(" "))
  return '<path d="M' + a + "C" + b + " " + c + " " + d + '" fill="none" stroke="#b4552a" stroke-width="4" stroke-linecap="round"/>'
}

const DULL = ["#9a8f86", "#6b625b", "#574f49"]
const DUSTY = ["#f7efe4", "#d8c8b4", "#c7b59e"]
const DUSTY_GRID = "#e6d9c6"
const before =
  cloud(["#f7efe4", "#cdbba3"]) + platform(0, 0, 7.4, 5.2, DUSTY, DUSTY_GRID) + RACKS.map((x) => rack(x, 0.9, { color: DULL, face: DULL_FACE })).join("") +
  disks("before-storage", 6, 1.5, 3, ["#c9bdb1", "#a09184", "#86786c"]) + platform(-0.6, 7.6, 2.6, 2.4, DUSTY, DUSTY_GRID) + platform(4.5, 7.4, 2.2, 1.9, DUSTY, DUSTY_GRID) +
  tangled([0.7, 8], [0.5, 3], [5, 6], [1.6, 1.9]) + tangled([5.6, 7.6], [1, 6], [7, 3], [2.8, 1.9]) + tangled([-2.4, 4.2], [2, 8], [1, 1], [4, 1.9]) +
  tangled([0.7, 8], [4, 8], [6, 4], [5.6, 1.6]) + tangled([5.6, 7.6], [5.5, 3], [0, 5], [1.6, 2]) + tangled([-2.4, 4.2], [-1, 2], [4, 5], [6, 2]) +
  building(0, 8.1, 1.4, 1.3, 1.6, ["#e6d8c4", "#c9b698", "#b5a184"], "#a09184") + laptop(4.95, 7.95, ["#d9cfc4", "#b3a799", "#998c7e"]) +
  '<polygon points="' + join([[9.6, 0.8], [13, 0.8], [13, 4.2], [9.6, 4.2]]) + '" fill="none" stroke="#8a4522" stroke-opacity=".55" stroke-width="2.5" stroke-dasharray="7 8"/>'
const after = ["cloud", "site", "servers", "storage", "core", "branch", "remote", "recovery-site"].map((name) => layers[name]).join("")

const directory = new URL("../public/art/", import.meta.url)
await mkdir(directory, { recursive: true })
await Promise.all(
  Object.entries({ ...layers, before, after }).map(([name, body]) =>
    writeFile(new URL(name + ".svg", directory), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + VIEW_BOX + '" width="832" height="512">' + body + "</svg>\n"),
  ),
)
