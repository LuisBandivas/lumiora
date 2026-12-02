// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import QRCode from 'qrcode'
import { SharePanel } from './SharePanel'

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn() } }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(QRCode.toDataURL as unknown as (text: string) => Promise<string>).mockResolvedValue('data:image/png;base64,AAAA')
})

describe('SharePanel address', () => {
  it('uses the current address by default', async () => {
    render(<SharePanel token="tok" label="folder" onStop={() => undefined} />)
    expect(screen.getByLabelText('Share link')).toHaveValue(`${window.location.origin}/share/tok`)
    await screen.findByRole('img', { name: /QR code/ })
  })

  it('uses the custom domain, in both the link and the QR code, when one is given', async () => {
    render(<SharePanel token="tok" label="folder" customHost="photos.studio.com" onStop={() => undefined} />)
    expect(screen.getByLabelText('Share link')).toHaveValue('https://photos.studio.com/share/tok')
    await screen.findByRole('img', { name: /QR code/ })
    expect(vi.mocked(QRCode.toDataURL as unknown as (text: string) => Promise<string>)).toHaveBeenCalledWith('https://photos.studio.com/share/tok', expect.anything())
  })
})
