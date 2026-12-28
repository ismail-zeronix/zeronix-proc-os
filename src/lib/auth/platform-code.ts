/**
 * Whether the platform console asks for the 6-digit authenticator code at sign-in. On unless the server sets
 * PLATFORM_LOGIN_CODE=off (docker-compose.saas.yml), for a demo install. Off, the password alone signs in, so keep it long.
 */
export const platformCodeRequired = (): boolean => process.env.PLATFORM_LOGIN_CODE?.trim().toLowerCase() !== "off";
