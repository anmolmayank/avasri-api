import type { Request, Response } from "express";

import * as userService from "../services/user.service.js";

import * as ApiResponse from "../utils/ApiResponse.js";
import catchAsync from "../utils/catchAsync.js";

import { httpStatus } from "../constants/httpStatus.js";
import { recordActivity } from "../services/activity-log.service.js";

/**
 * ------------------------------------------------------------------
 * @desc    Get all users
 * @route   GET /api/v1/users
 * @access  Owner only
 * ------------------------------------------------------------------
 */
export const getUsers = catchAsync(async (req: Request, res: Response) => {
  const propertyId = req.propertyContext!.propertyId;
  const query = req.validated.query as { email?: string };
  const email = query.email;
  const users = await userService.getUsers(propertyId, email);

  return ApiResponse.ok(res, users, "Users fetched successfully.");
});

/**
 * ------------------------------------------------------------------
 * @desc    Get user by ID
 * @route   GET /api/v1/users/:id
 * @access  Owner only
 * ------------------------------------------------------------------
 */
export const getUserById = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.validated.params as {
    id: string;
  };

  const user = await userService.getUserById(id, req.propertyContext!.propertyId);

  return ApiResponse.ok(res, user, "User fetched successfully.");
});

/**
 * ------------------------------------------------------------------
 * @desc    Create a new user
 * @route   POST /api/v1/users
 * @access  Public
 * ------------------------------------------------------------------
 *
 * Creates a new user using validated request data.
 * ------------------------------------------------------------------
 */
export const createUser = catchAsync(async (req: Request, res: Response) => {
  const { body } = req.validated;

  const createdUser = await userService.createUser(
    body as {
      name: string;
      email: string;
      password: string;
    },
  );
  await recordActivity({ actor_id: String(createdUser._id), actor_role: "unassigned", action: "USER_REGISTERED", description: "Registered a pending account.", target_type: "user", target_id: String(createdUser._id) });

  return ApiResponse.created(res, createdUser, "User created successfully.");
});

/**
 * ------------------------------------------------------------------
 * Update User
 * ------------------------------------------------------------------
 *
 * Owner-managed update of account details, role, and optional tenant link.
 *
 * Route:
 * PATCH /api/v1/users/:id
 * ------------------------------------------------------------------
 */
export const updateUser = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.validated.params as { id: string };
  const { body } = req.validated;

  const updatedUser = await userService.updateUser(
    id,
    req.propertyContext!.propertyId,
    body as { name?: string; email?: string },
  );
  await recordActivity({ property_id: req.propertyContext!.propertyId, actor_id: String(req.user!._id), actor_role: "owner", action: "USER_UPDATED", description: `Updated user ${id}.`, target_type: "user", target_id: id });

  return ApiResponse.success(
    res,
    httpStatus.OK,
    updatedUser,
    "User updated successfully.",
  );
});

/**
 * ------------------------------------------------------------------
 * Delete User
 * ------------------------------------------------------------------
 *
 * Owner-only deletion of a user account.
 *
 * Route:
 * DELETE /api/v1/users/:id
 * ------------------------------------------------------------------
 */
export const deleteUser = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.validated.params as { id: string };

  await userService.deleteUser(id, String(req.user!._id));
  await recordActivity({ property_id: req.propertyContext!.propertyId, actor_id: String(req.user!._id), actor_role: "owner", action: "USER_DELETED", description: `Deleted user ${id}.`, target_type: "user", target_id: id });

  return ApiResponse.success(
    res,
    httpStatus.OK,
    null,
    "User deleted successfully.",
  );
});
