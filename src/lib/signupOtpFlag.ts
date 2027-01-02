// Client-safe switch for "verify the phone on WhatsApp before sign-up".
//
// Off until the yff_login_otp authentication template is approved in WhatsApp
// Manager AND the OTP transport on that environment is WhatsApp. Turning it on
// with neither in place would leave nobody able to create an account.
// NEXT_PUBLIC_ so the signup forms (client components) and the register routes
// read the same value — it is baked in at build time, so a change needs a redeploy.
export function isSignupOtpRequired(): boolean {
  return process.env.NEXT_PUBLIC_SIGNUP_OTP === '1'
}
