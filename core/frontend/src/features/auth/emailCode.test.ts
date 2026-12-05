import { describe, expect, it } from 'vitest'
import { cleanCode, codeErrorMessage, isCodeComplete, isPlausibleEmail, secondsLeft, sendErrorMessage } from './emailCode'

describe('cleanCode', () => {
  it('keeps digits only, so a pasted code with spaces or dashes works', () => {
    expect(cleanCode('123 456')).toBe('123456')
    expect(cleanCode('123-456')).toBe('123456')
    expect(cleanCode(' 12a3b4 ')).toBe('1234')
  })

  it('never keeps more than one code of digits', () => {
    expect(cleanCode('12345678')).toBe('123456')
  })
})

describe('isCodeComplete', () => {
  it('is true only for a full code', () => {
    expect(isCodeComplete('12345')).toBe(false)
    expect(isCodeComplete('123456')).toBe(true)
    expect(isCodeComplete('')).toBe(false)
  })
})

describe('isPlausibleEmail', () => {
  it('catches the obvious mistakes without pretending to validate an address', () => {
    expect(isPlausibleEmail('eva@example.test')).toBe(true)
    expect(isPlausibleEmail(' eva@example.test ')).toBe(true)
    expect(isPlausibleEmail('eva')).toBe(false)
    expect(isPlausibleEmail('eva@')).toBe(false)
    expect(isPlausibleEmail('eva @x.test')).toBe(false)
  })
})

describe('codeErrorMessage', () => {
  it('explains a wrong or expired code', () => {
    const wrong = 'That code is not right or has expired. Check it, or send a new code.'
    expect(codeErrorMessage({ code: 'otp_expired', message: 'Token has expired or is invalid' })).toBe(wrong)
    expect(codeErrorMessage({ message: 'Token has expired or is invalid' })).toBe(wrong)
  })

  it('explains asking too often', () => {
    const slow = 'Please wait a minute before asking for another code.'
    expect(codeErrorMessage({ status: 429, message: 'x' })).toBe(slow)
    expect(codeErrorMessage({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' })).toBe(slow)
    expect(codeErrorMessage({ message: 'For security purposes, you can only request this after 42 seconds.' })).toBe(slow)
  })

  it('hides anything unexpected', () => {
    expect(codeErrorMessage(new Error('TypeError: Failed to fetch'))).toBe('Could not sign you in with that code. Please try again.')
    expect(codeErrorMessage(null)).toBe('Could not sign you in with that code. Please try again.')
    expect(codeErrorMessage('boom')).toBe('Could not sign you in with that code. Please try again.')
  })
})

describe('sendErrorMessage', () => {
  it('keeps the wait message and otherwise asks the person to check the address', () => {
    expect(sendErrorMessage({ status: 429, message: 'x' })).toBe('Please wait a minute before asking for another code.')
    expect(sendErrorMessage({ message: 'Unable to validate email address: invalid format' })).toBe('Could not send a code to that address. Check it and try again.')
    expect(sendErrorMessage(new Error('Failed to fetch'))).toBe('Could not send a code to that address. Check it and try again.')
  })
})

describe('secondsLeft', () => {
  it('rounds up and never goes below zero', () => {
    expect(secondsLeft(10_500, 10_000)).toBe(1)
    expect(secondsLeft(12_000, 10_000)).toBe(2)
    expect(secondsLeft(9_000, 10_000)).toBe(0)
  })
})
