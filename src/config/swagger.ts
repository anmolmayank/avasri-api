/**
 * ==========================================================================
 * File: swagger.ts
 * Layer: Configuration
 * ==========================================================================
 * Configures the OpenAPI document used by Swagger UI.
 *
 * The API keeps its existing Swagger UI endpoint at /api-docs. This document
 * deliberately focuses the expanded endpoint documentation on Authentication
 * (including Platform Admin authentication) while retaining the existing
 * domain tags so the rest of the API can be documented incrementally.
 * ==========================================================================
 */

import swaggerJsdoc from "swagger-jsdoc";
import type { Options } from "swagger-jsdoc";

const options: Options = {
    definition: {
        openapi: "3.0.3",
        info: {
            title: "Avasri API",
            version: "1.0.0",
            description: "OpenAPI documentation for the Avasri platform API.",
        },
        servers: [
            {
                // Swagger UI uses the same host as the browser, with the
                // versioned API prefix applied to every documented operation.
                url: "/api/v1",
                description: "Current API version",
            },
        ],
        tags: [
            {
                name: "Authentication",
                description: "Owner/Tenant authentication and Platform Admin authentication and account security.",
            },
            {
                name: "Tenants",
                description: "Tenant management APIs.",
            },
            {
                name: "Users",
                description: "Identity account management APIs.",
            },
            {
                name: "Properties",
                description: "Property and property membership access APIs.",
            },
            {
                name: "Activity Logs",
                description: "Activity log management APIs.",
            },
            {
                name: "Chat",
                description: "Application-scoped AI chatbot APIs.",
            },
            {
                name: "Tenant Portal",
                description: "Tenant-scoped self-service APIs.",
            },
            {
                name: "Maintenance Tickets",
                description: "Tenant ticket creation and owner-only ticket management APIs.",
            },
        ],
        components: {
            securitySchemes: {
                BearerAuth: {
                    type: "http",
                    scheme: "bearer",
                    bearerFormat: "JWT",
                    description: "Enter the access token returned by a successful login. Do not include the `Bearer ` prefix in the token field; Swagger adds it automatically.",
                },
            },
            schemas: {
                LoginRequest: {
                    type: "object",
                    additionalProperties: false,
                    required: ["email", "password"],
                    properties: {
                        email: {
                            type: "string",
                            format: "email",
                            example: "owner@example.com",
                        },
                        password: {
                            type: "string",
                            format: "password",
                            writeOnly: true,
                            example: "YourAccountPassword",
                        },
                    },
                },
                AdminLoginRequest: {
                    type: "object",
                    additionalProperties: false,
                    required: ["email", "password"],
                    properties: {
                        email: {
                            type: "string",
                            format: "email",
                            example: "platform-admin@example.com",
                        },
                        password: {
                            type: "string",
                            format: "password",
                            writeOnly: true,
                            description: "Password for an active account provisioned with platformRole=platform_admin.",
                        },
                    },
                },
                AdminChangePasswordRequest: {
                    type: "object",
                    additionalProperties: false,
                    required: ["currentPassword", "newPassword"],
                    properties: {
                        currentPassword: {
                            type: "string",
                            format: "password",
                            writeOnly: true,
                            description: "The current password of the authenticated Platform Admin.",
                        },
                        newPassword: {
                            type: "string",
                            format: "password",
                            writeOnly: true,
                            minLength: 12,
                            maxLength: 72,
                            description: "Must contain at least 12 characters and no more than 72 UTF-8 bytes (bcrypt limit). It must differ from the current password.",
                        },
                    },
                    description: "Only these two fields are accepted. The target user is derived from the authenticated JWT; callers cannot supply another user's ID or email.",
                },
                PropertyMembership: {
                    type: "object",
                    required: ["membershipId", "propertyId", "propertyName", "role", "status", "tenantId"],
                    properties: {
                        membershipId: { type: "string", example: "68a000000000000000000001" },
                        propertyId: { type: "string", example: "68a000000000000000000002" },
                        propertyName: { type: "string", example: "SA Residency" },
                        role: { type: "string", enum: ["owner", "tenant"] },
                        status: { type: "string", enum: ["pending", "active", "revoked"] },
                        tenantId: { type: "string", nullable: true, example: null },
                    },
                },
                AuthenticatedUser: {
                    type: "object",
                    required: ["_id", "name", "email", "accountStatus", "memberships", "createdAt", "updatedAt"],
                    properties: {
                        _id: { type: "string", example: "68a000000000000000000003" },
                        name: { type: "string", example: "Avasri Owner" },
                        email: { type: "string", format: "email", example: "owner@example.com" },
                        accountStatus: { type: "string", enum: ["pending", "active", "disabled"] },
                        memberships: {
                            type: "array",
                            items: { "$ref": "#/components/schemas/PropertyMembership" },
                        },
                        createdAt: { type: "string", format: "date-time" },
                        updatedAt: { type: "string", format: "date-time" },
                    },
                },
                PlatformAdminIdentity: {
                    type: "object",
                    required: ["_id", "name", "email", "accountStatus", "platformRole"],
                    properties: {
                        _id: { type: "string", example: "68a000000000000000000004" },
                        name: { type: "string", example: "Avasri Platform Admin" },
                        email: { type: "string", format: "email", example: "platform-admin@example.com" },
                        accountStatus: { type: "string", enum: ["pending", "active", "disabled"], example: "active" },
                        platformRole: { type: "string", enum: ["platform_admin"], example: "platform_admin" },
                    },
                },
                LoginResponse: {
                    type: "object",
                    required: ["success", "message", "data"],
                    properties: {
                        success: { type: "boolean", example: true },
                        message: { type: "string", example: "Login successful." },
                        data: {
                            type: "object",
                            required: ["accessToken", "user"],
                            properties: {
                                accessToken: { type: "string", description: "JWT access token." },
                                user: { "$ref": "#/components/schemas/AuthenticatedUser" },
                            },
                        },
                        meta: { type: "object", additionalProperties: true },
                    },
                },
                CurrentUserResponse: {
                    type: "object",
                    required: ["success", "message", "data"],
                    properties: {
                        success: { type: "boolean", example: true },
                        message: { type: "string", example: "Current user fetched successfully." },
                        data: { "$ref": "#/components/schemas/AuthenticatedUser" },
                        meta: { type: "object", additionalProperties: true },
                    },
                },
                AdminLoginResponse: {
                    type: "object",
                    required: ["success", "message", "data"],
                    properties: {
                        success: { type: "boolean", example: true },
                        message: { type: "string", example: "Admin login successful." },
                        data: {
                            type: "object",
                            required: ["accessToken", "user"],
                            properties: {
                                accessToken: { type: "string", description: "JWT access token." },
                                user: { "$ref": "#/components/schemas/PlatformAdminIdentity" },
                            },
                        },
                        meta: { type: "object", additionalProperties: true },
                    },
                },
                AdminIdentityResponse: {
                    type: "object",
                    required: ["success", "message", "data"],
                    properties: {
                        success: { type: "boolean", example: true },
                        message: { type: "string", example: "Admin identity fetched successfully." },
                        data: { "$ref": "#/components/schemas/PlatformAdminIdentity" },
                        meta: { type: "object", additionalProperties: true },
                    },
                },
                AdminPasswordChangeResponse: {
                    type: "object",
                    required: ["success", "message", "data"],
                    properties: {
                        success: { type: "boolean", example: true },
                        message: { type: "string", example: "Password updated successfully. Please sign in again." },
                        data: {
                            type: "object",
                            required: ["passwordUpdated", "sessionsRevoked"],
                            properties: {
                                passwordUpdated: { type: "boolean", example: true },
                                sessionsRevoked: { type: "boolean", example: true },
                            },
                        },
                        meta: { type: "object", additionalProperties: true },
                    },
                },
                ErrorResponse: {
                    type: "object",
                    required: ["success", "message"],
                    properties: {
                        success: { type: "boolean", example: false },
                        message: { type: "string", example: "Invalid email or password." },
                        errors: {
                            type: "array",
                            items: { type: "object", additionalProperties: true },
                        },
                    },
                },
            },
        },
    },
    // Keep the existing route-annotation discovery convention.
    apis: ["./src/routes/*.ts"],
};

const swaggerSpec = swaggerJsdoc(options);

export default swaggerSpec;
