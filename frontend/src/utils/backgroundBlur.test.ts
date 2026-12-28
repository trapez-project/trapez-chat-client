import { describe, expect, it } from 'vitest'
// The bytes themselves, as a data: URL. The project has no Node types, so the
// file is read through the bundler rather than through `fs`.
import inlined from '../assets/selfie_segmenter.tflite?inline'
import { BLUR_MODEL_SHA256, isSoftwareRenderer, modelUrl, wasmDirectory } from './backgroundBlur'

async function sha256(dataUrl: string): Promise<string> {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The model is a file of trained weights from Google, and nobody can read
 * what is in it. What can be checked is that it is still the file that was
 * fetched and looked at: a changed model is a decision, not a side effect of
 * some other change, and this test is where that decision has to be made.
 */
describe('the background blur', () => {
  it('ships the segmentation model it was reviewed with', async () => {
    expect(inlined.length).toBeGreaterThan(300_000)
    expect(await sha256(inlined)).toBe(BLUR_MODEL_SHA256)
  })

  it('is not offered where WebGL draws without a graphics card', () => {
    for (const renderer of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'Google SwiftShader',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ]) {
      expect(isSoftwareRenderer(renderer)).toBe(true)
    }
    for (const renderer of [
      'ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)',
      'Apple GPU',
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      '',
    ]) {
      expect(isSoftwareRenderer(renderer)).toBe(false)
    }
  })

  it('loads everything from this server, never from a CDN or from Google', () => {
    for (const address of [wasmDirectory(), modelUrl]) {
      expect(address.startsWith('/')).toBe(true)
      expect(address).not.toMatch(/^\/\//)
    }
  })
})
