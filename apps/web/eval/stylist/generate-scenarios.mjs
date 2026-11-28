import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url));
const bases = JSON.parse(await readFile(path.join(dir, "scenarios.json"), "utf8"));
const colors = ["navy", "moss", "chalk", "sand", "ink", "slate"];
const cities = [["Cairo", "القاهرة"], ["Giza", "الجيزة"], ["Alexandria", "إسكندرية"], ["Aswan", "أسوان"], ["Mansoura", "المنصورة"]];
const weather = [[12, 20, 0, "Clear"], [8, 13, 15, "Cloudy"], [20, 31, 0, "Clear"], [14, 21, 80, "Rain"]];
const scenarios = [];
for (let round = 0; round < 10; round++) for (let n = 0; n < bases.length; n++) {
  const s = structuredClone(bases[n]);
  const idx = round * bases.length + n;
  const day = new Date(Date.UTC(2027, 0, 1 + idx)).toISOString().slice(0, 10);
  const [city, arCity] = cities[(round + Math.floor(n / 2)) % cities.length];
  const oldCity = s.city;
  const aliases = { Cairo: "القاهرة", Giza: "الجيزة", Alexandria: "إسكندرية", Aswan: "أسوان", Mansoura: "المنصورة" };
  s.message = s.message.replaceAll(s.date, day).replaceAll(oldCity, city).replaceAll(aliases[oldCity], arCity);
  s.id = `generated-${String(idx + 1).padStart(3, "0")}-${s.id}`;
  s.city = city; s.date = day; s.intent_labels.date = day;
  s.palette = { top: colors[(round + n) % 6], bottom: colors[(round * 2 + n + 1) % 6] };
  if (s.expect.must_call_get_weather) {
    const [min, max, rain, condition] = weather[(round + n) % weather.length];
    s.forecast = { date: day, city, temperature_min_c: min, temperature_max_c: max, precipitation_probability_percent: rain, wind_max_kmh: 12, condition };
    if (rain >= 50) s.fixture = "rain";
  }
  scenarios.push(s);
}
await mkdir(path.join(dir, "results"), { recursive: true });
await writeFile(path.join(dir, "results", "generated-scenarios.json"), JSON.stringify(scenarios, null, 2) + "\n");
console.log(`Generated ${scenarios.length} scenarios, in six batches of 50.`);
