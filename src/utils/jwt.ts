/** JWT creation and verification helpers for access-token authentication. */
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { env } from "../config/env.js";

export interface AccessTokenPayload extends JwtPayload {
    readonly userId: string;
    /** Missing on older tokens; treated as version 0 for backward compatibility. */
    readonly authTokenVersion?: number;
}

/** Include the user's current authTokenVersion so sensitive changes can revoke prior tokens. */
export const generateAccessToken = (userId: string, authTokenVersion = 0): string => {
    const payload: AccessTokenPayload = { userId, authTokenVersion };
    const options: SignOptions = { expiresIn: env.jwtExpiresIn };
    return jwt.sign(payload, env.jwtSecret, options);
};

export const verifyAccessToken = (token: string): AccessTokenPayload => {
    const decodedToken = jwt.verify(token, env.jwtSecret);
    if (typeof decodedToken === "string") throw new TypeError("Invalid JWT payload.");
    return decodedToken as AccessTokenPayload;
};
