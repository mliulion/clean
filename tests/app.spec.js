// @ts-check
const fs = require("node:fs/promises");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

/** Setea una regla (llave = regex, valor = reemplazo) en la fila `index`. */
async function setRule(page, index, pattern, replacement) {
  const row = page.locator("#tabla tbody tr").nth(index);
  await row.locator("input").nth(0).fill(pattern);
  await row.locator("input").nth(1).fill(replacement);
}

/** Agrega una fila debajo de la última y devuelve su índice. */
async function addRow(page) {
  const rows = page.locator("#tabla tbody tr");
  const next = await rows.count();
  await rows.last().getByRole("button", { name: "↓➕" }).click();
  return next;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test.describe("motor de reemplazo", () => {
  test("arranca con una fila vacía", async ({ page }) => {
    await expect(page.locator("#tabla tbody tr")).toHaveCount(1);
    await expect(page.locator("#textarea_output")).toHaveValue("");
  });

  test("aplica reglas simples al escribir", async ({ page }) => {
    await setRule(page, 0, "Juan", "SUJETO_1");
    await page.locator("#textarea_input").fill("Juan y Juan");
    await expect(page.locator("#textarea_output")).toHaveValue("SUJETO_1 y SUJETO_1");
  });

  test("ignora mayúsculas y minúsculas", async ({ page }) => {
    await setRule(page, 0, "juan", "SUJETO_1");
    await page.locator("#textarea_input").fill("JUAN, Juan y jUaN");
    await expect(page.locator("#textarea_output")).toHaveValue("SUJETO_1, SUJETO_1 y SUJETO_1");
  });

  test("soporta grupos de captura $1 y $2", async ({ page }) => {
    await setRule(page, 0, "(\\w+)@(\\w+)\\.com", "$2--$1");
    await page.locator("#textarea_input").fill("ana@ejemplo.com");
    await expect(page.locator("#textarea_output")).toHaveValue("ejemplo--ana");
  });

  // Pendiente: $1 se sustituye con replaceAll() antes de mirar $10, así que
  // "$10" termina siendo "a0" en vez del grupo 10 ("j").
  test.fail("resuelve $10 antes que $1", async ({ page }) => {
    await setRule(
      page,
      0,
      "(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)",
      "$10$1"
    );
    await page.locator("#textarea_input").fill("abcdefghij");
    await expect(page.locator("#textarea_output")).toHaveValue("ja");
  });

  test("no rompe con una regex inválida", async ({ page }) => {
    await setRule(page, 0, "(", "x");
    await page.locator("#textarea_input").fill("texto sin tocar");
    await expect(page.locator("#textarea_output")).toHaveValue("texto sin tocar");
  });

  // Comportamiento esperado del reemplazo de JS que la app todavía no implementa.
  test.fail("interpreta $$ como un dólar literal", async ({ page }) => {
    await setRule(page, 0, "X", "$$");
    await page.locator("#textarea_input").fill("X");
    await expect(page.locator("#textarea_output")).toHaveValue("$");
  });
});

test.describe("edición de reglas", () => {
  test("agrega, reordena y limpia filas", async ({ page }) => {
    const rows = page.locator("#tabla tbody tr");
    await setRule(page, 0, "a", "1");

    const second = await addRow(page);
    await expect(rows).toHaveCount(second + 1);
    await setRule(page, second, "b", "2");

    // mover la segunda fila hacia arriba
    await rows.nth(second).getByRole("button", { name: "⬆" }).click();
    await expect(rows.nth(0).locator("input").nth(0)).toHaveValue("b");
    await expect(rows.nth(0).locator("input").nth(1)).toHaveValue("2");

    // limpiar fila (pide confirmación)
    page.once("dialog", (dialog) => dialog.accept());
    await rows.nth(0).getByRole("button", { name: "🧹" }).click();
    await expect(rows.nth(0).locator("input").nth(0)).toHaveValue("");
    await expect(rows.nth(0).locator("input").nth(1)).toHaveValue("");
  });

  test("exporta las reglas a JSON", async ({ page }) => {
    await setRule(page, 0, "Juan", "SUJETO_1");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#exportBtn").click(),
    ]);

    expect(download.suggestedFilename()).toBe("clean-config.json");
    const path = await download.path();
    const json = JSON.parse(await fs.readFile(path, "utf8"));
    expect(json.rules).toEqual([{ pattern: "Juan", replacement: "SUJETO_1" }]);
  });

  test("importa reglas desde un JSON", async ({ page }) => {
    const config = {
      rules: [
        { pattern: "Juan", replacement: "SUJETO_1" },
        { pattern: "(\\d{7,8})", replacement: "RUT_OCULTO" },
      ],
    };

    await page.locator("#importFile").setInputFiles({
      name: "clean-config.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(config)),
    });

    const rows = page.locator("#tabla tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator("input").nth(0)).toHaveValue("Juan");
    await expect(rows.nth(1).locator("input").nth(0)).toHaveValue("(\\d{7,8})");

    await page.locator("#textarea_input").fill("Juan, 12345678");
    await expect(page.locator("#textarea_output")).toHaveValue("SUJETO_1, RUT_OCULTO");
  });
});

test.describe("persistencia cifrada", () => {
  test("cifra las reglas en sessionStorage y no deja texto en claro", async ({ page }) => {
    await page.locator("#passwordInput").fill("clave-secreta");
    await page.locator("#unlockBtn").click();
    await setRule(page, 0, "Juan", "SUJETO_1");

    const raw = await page.evaluate(() => sessionStorage.getItem("clean_tool_state"));
    expect(raw).not.toBeNull();
    const payload = JSON.parse(raw);
    expect(payload).toHaveProperty("expiresAt");
    expect(payload.encrypted.iv).toHaveLength(12);
    expect(raw).not.toContain("Juan");
    expect(raw).not.toContain("SUJETO_1");
  });

  test("desbloquea con la clave correcta y restaura las reglas", async ({ page }) => {
    await page.locator("#passwordInput").fill("clave-secreta");
    await page.locator("#unlockBtn").click();
    await setRule(page, 0, "Juan", "SUJETO_1");

    await page.reload();
    await expect(page.locator("#tabla tbody tr").first().locator("input").nth(0)).toHaveValue("");

    await page.locator("#passwordInput").fill("clave-secreta");
    await page.locator("#unlockBtn").click();

    await expect(page.locator("#tabla tbody tr").first().locator("input").nth(0)).toHaveValue("Juan");
    await expect(page.locator("#tabla tbody tr").first().locator("input").nth(1)).toHaveValue("SUJETO_1");
  });

  // Pendiente: `loadState()` está comentada al final de app.js, por eso no se
  // restaura nada al recargar (solo al pulsar "Desbloquear").
  test.fail("restaura las reglas al recargar la página", async ({ page }) => {
    await page.locator("#passwordInput").fill("clave-secreta");
    await page.locator("#unlockBtn").click();
    await setRule(page, 0, "Juan", "SUJETO_1");

    await page.reload();
    await expect(page.locator("#tabla tbody tr").first().locator("input").nth(0)).toHaveValue("Juan");
  });

  // Pendiente: sin clave, `saveState()` cifra con SHA-256("") sin avisar.
  test.fail("exige una clave antes de persistir", async ({ page }) => {
    await setRule(page, 0, "Juan", "SUJETO_1");
    const raw = await page.evaluate(() => sessionStorage.getItem("clean_tool_state"));
    expect(raw).toBeNull();
  });
});

test.describe("versión", () => {
  test("muestra versión semver y timestamp abajo a la izquierda", async ({ page }) => {
    const pkg = JSON.parse(
      await fs.readFile(path.join(__dirname, "..", "package.json"), "utf8")
    );

    const version = page.locator("#appVersion");
    await expect(version).toBeVisible();

    const text = (await version.textContent()).trim();
    expect(text).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)? \d{8}_\d{6}$/);

    const [semver, timestamp] = text.split(" ");
    expect(semver).toBe(pkg.version);

    // el timestamp debe ser una fecha UTC real (AAAAMMDD_HHMMSS) no futura
    const date = new Date(
      Date.UTC(
        Number(timestamp.slice(0, 4)),
        Number(timestamp.slice(4, 6)) - 1,
        Number(timestamp.slice(6, 8)),
        Number(timestamp.slice(9, 11)),
        Number(timestamp.slice(11, 13)),
        Number(timestamp.slice(13, 15))
      )
    );
    const roundTrip =
      `${date.getUTCFullYear()}` +
      `${String(date.getUTCMonth() + 1).padStart(2, "0")}` +
      `${String(date.getUTCDate()).padStart(2, "0")}_` +
      `${String(date.getUTCHours()).padStart(2, "0")}` +
      `${String(date.getUTCMinutes()).padStart(2, "0")}` +
      `${String(date.getUTCSeconds()).padStart(2, "0")}`;
    expect(roundTrip).toBe(timestamp);
    expect(date.getTime()).toBeLessThanOrEqual(Date.now() + 60_000);

    // posición: abajo a la izquierda, en letra chica
    const box = await version.boundingBox();
    const viewport = page.viewportSize();
    expect(box.x).toBeLessThan(40);
    expect(box.y + box.height).toBeGreaterThan(viewport.height - 40);

    const style = await version.evaluate((el) => {
      const s = getComputedStyle(el);
      return { position: s.position, fontSize: parseFloat(s.fontSize) };
    });
    expect(style.position).toBe("fixed");
    expect(style.fontSize).toBeLessThanOrEqual(12);
  });

  test("version.js está sincronizado con package.json", async () => {
    const root = path.join(__dirname, "..");
    const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
    const js = await fs.readFile(path.join(root, "version.js"), "utf8");

    const match = js.match(/version:\s*"([^"]+)"/);
    expect(match, "version.js debe declarar CLEAN_VERSION").not.toBeNull();
    expect(match[1]).toBe(pkg.version);
    expect(js).toMatch(/timestamp:\s*"\d{8}_\d{6}"/);
  });
});

test.describe("portapapeles", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("pega en la entrada y recalcula la salida", async ({ page }) => {
    await setRule(page, 0, "Juan", "SUJETO_1");
    await page.evaluate(() => navigator.clipboard.writeText("Juan"));

    await page
      .locator(".textarea-wrap")
      .first()
      .getByRole("button", { name: "Pegar en el texto de entrada" })
      .click();

    await expect(page.locator("#textarea_input")).toHaveValue("Juan");
    await expect(page.locator("#textarea_output")).toHaveValue("SUJETO_1");
  });

  test("copia el contenido del textarea de salida", async ({ page }) => {
    await setRule(page, 0, "a", "b");
    await page.locator("#textarea_input").fill("a");
    await expect(page.locator("#textarea_output")).toHaveValue("b");

    await page
      .locator(".textarea-wrap")
      .nth(1)
      .getByRole("button", { name: "Copiar el texto de salida" })
      .click();

    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("b");
  });

  test("cada textarea tiene pegar y copiar en la esquina superior derecha", async ({ page }) => {
    const wraps = page.locator(".textarea-wrap");
    await expect(wraps).toHaveCount(2);

    for (let i = 0; i < 2; i++) {
      const wrap = wraps.nth(i);
      await expect(wrap.locator(".icon-btn")).toHaveCount(2);

      const wrapBox = await wrap.boundingBox();
      const toolsBox = await wrap.locator(".textarea-tools").boundingBox();

      expect(toolsBox.x + toolsBox.width).toBeGreaterThan(wrapBox.x + wrapBox.width - 16);
      expect(toolsBox.y).toBeLessThan(wrapBox.y + 16);
    }
  });
});
