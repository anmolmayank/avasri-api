/** Types crossing the Node.js → FastAPI chat boundary. */

export type ChatRole = "owner" | "tenant";

/** Client-provided portion of the chat request. */
export interface ChatRequest {
    message: string;
}

/** A backend-selected in-app destination. Never accept arbitrary model URLs. */
export interface ChatNavigation {
    label: string;
    path: string;
}

/** Trusted internal request: role is added from active server-side membership. */
export interface ChatServiceRequest extends ChatRequest {
    role: ChatRole;
}

/** Successful response returned by FastAPI. */
export interface ChatServiceResponse {
    message: string;
    provider: "ollama" | "policy";
    navigation: ChatNavigation | null;
}
