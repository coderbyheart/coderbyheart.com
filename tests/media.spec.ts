import { expect, test } from "@playwright/test"

test("locally stored SVG diagrams are served", async ({ request }) => {
  const page = await request.get("/voice-dictation-in-kde-with-melious/")
  expect(page.status()).toBe(200)
  const html = await page.text()

  const img = /<img[^>]+src="(\/media\/dictate-architecture\.svg)"/.exec(html)
  expect(img).not.toBeNull()

  const svg = await request.get(img![1])
  expect(svg.status()).toBe(200)
  expect(svg.headers()["content-type"]).toMatch(/svg/)
})
