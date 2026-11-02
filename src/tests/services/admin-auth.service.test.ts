import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";

import * as adminAuthService from "../../services/admin-auth.service.js";
import * as userRepository from "../../repositories/user.repository.js";
import * as jwtUtils from "../../utils/jwt.js";

const activeAdmin = {
  _id: "admin-user-id",
  name: "Platform Admin",
  email: "admin@example.com",
  accountStatus: "active",
  platformRole: "platform_admin",
  authTokenVersion: 3,
  password: "stored-bcrypt-hash",
};

describe("Admin authentication and password management", () => {
  beforeEach(() => {
    // Restore spies between tests so mock implementations do not leak.
    vi.restoreAllMocks();
  });

  it("issues an Admin token only for an active platform_admin identity", async () => {
    vi.spyOn(userRepository, "findByEmailWithPassword").mockResolvedValue(
      activeAdmin as never,
    );

    vi.spyOn(bcrypt, "compare").mockResolvedValue(true as never);

    const tokenSpy = vi
      .spyOn(jwtUtils, "generateAccessToken")
      .mockReturnValue("admin-token");

    const result = await adminAuthService.loginAdmin({
      email: "admin@example.com",
      password: "correct-password",
    });

    expect(result.user.platformRole).toBe("platform_admin");
    expect(result.user).not.toHaveProperty("password");
    expect(result.accessToken).toBe("admin-token");

    // The token must include the user's current session version.
    expect(tokenSpy).toHaveBeenCalledWith("admin-user-id", 3);
  });

  it("rejects an Owner even when the password is correct", async () => {
    vi.spyOn(userRepository, "findByEmailWithPassword").mockResolvedValue({
      ...activeAdmin,
      platformRole: null,
    } as never);

    vi.spyOn(bcrypt, "compare").mockResolvedValue(true as never);

    const tokenSpy = vi.spyOn(jwtUtils, "generateAccessToken");

    await expect(
      adminAuthService.loginAdmin({
        email: "owner@example.com",
        password: "correct-password",
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(tokenSpy).not.toHaveBeenCalled();
  });

  it("changes the Admin's own password and revokes existing sessions", async () => {
    vi.spyOn(userRepository, "findByIdWithPassword").mockResolvedValue(
      activeAdmin as never,
    );

    // First comparison verifies the current password.
    // Second comparison ensures the new password is not being reused.
    const compareSpy = vi
      .spyOn(bcrypt, "compare")
      .mockResolvedValueOnce(true as never)
      .mockResolvedValueOnce(false as never);

    vi.spyOn(bcrypt, "hash").mockResolvedValue("new-password-hash" as never);

    const updateSpy = vi
      .spyOn(userRepository, "updatePasswordAndRevokeSessions")
      .mockResolvedValue({
        _id: "admin-user-id",
      } as never);

    await expect(
      adminAuthService.changeOwnAdminPassword("admin-user-id", {
        currentPassword: "Current-password-2026",
        newPassword: "New-password-2026",
      }),
    ).resolves.toEqual({
      passwordUpdated: true,
      sessionsRevoked: true,
    });

    expect(compareSpy).toHaveBeenNthCalledWith(
      1,
      "Current-password-2026",
      "stored-bcrypt-hash",
    );

    expect(compareSpy).toHaveBeenNthCalledWith(
      2,
      "New-password-2026",
      "stored-bcrypt-hash",
    );

    expect(bcrypt.hash).toHaveBeenCalledWith(
      "New-password-2026",
      expect.any(Number),
    );

    // This repository operation also increments authTokenVersion.
    expect(updateSpy).toHaveBeenCalledWith(
      "admin-user-id",
      "new-password-hash",
    );
  });

  it("rejects a password change when the current password is incorrect", async () => {
    vi.spyOn(userRepository, "findByIdWithPassword").mockResolvedValue(
      activeAdmin as never,
    );

    vi.spyOn(bcrypt, "compare").mockResolvedValue(false as never);

    const hashSpy = vi.spyOn(bcrypt, "hash");
    const updateSpy = vi.spyOn(
      userRepository,
      "updatePasswordAndRevokeSessions",
    );

    await expect(
      adminAuthService.changeOwnAdminPassword("admin-user-id", {
        currentPassword: "Incorrect-current-password",
        newPassword: "New-password-2026",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });

    // A failed current-password check must never update credentials.
    expect(hashSpy).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("rejects a new password that matches the current password", async () => {
    vi.spyOn(userRepository, "findByIdWithPassword").mockResolvedValue(
      activeAdmin as never,
    );

    // Both current and new passwords match the stored hash.
    vi.spyOn(bcrypt, "compare")
      .mockResolvedValueOnce(true as never)
      .mockResolvedValueOnce(true as never);

    const hashSpy = vi.spyOn(bcrypt, "hash");
    const updateSpy = vi.spyOn(
      userRepository,
      "updatePasswordAndRevokeSessions",
    );

    await expect(
      adminAuthService.changeOwnAdminPassword("admin-user-id", {
        currentPassword: "Same-password-2026",
        newPassword: "Same-password-2026",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(hashSpy).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("rejects password changes for accounts without active Platform Admin access", async () => {
    vi.spyOn(userRepository, "findByIdWithPassword").mockResolvedValue({
      ...activeAdmin,
      platformRole: null,
    } as never);

    const compareSpy = vi.spyOn(bcrypt, "compare");
    const updateSpy = vi.spyOn(
      userRepository,
      "updatePasswordAndRevokeSessions",
    );

    await expect(
      adminAuthService.changeOwnAdminPassword("admin-user-id", {
        currentPassword: "Current-password-2026",
        newPassword: "New-password-2026",
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
    });

    // Reject authorization before performing password operations.
    expect(compareSpy).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
