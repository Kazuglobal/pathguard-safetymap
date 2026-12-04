import { describe, expect, it, vi } from "vitest"
import { logServerError } from "@/lib/server-error-log"

describe("server error logs", () => {
  it.each([400, 404, 500, 503])("retains status %i and omits raw upstream content", (status) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    try {
      logServerError("upstream.test", { status, message: "private details", body: "private response" })
      expect(log.mock.calls).toEqual([["upstream.test", {
        name: "OperationError", message: "Server operation failed", status,
      }]])
    } finally {
      log.mockRestore()
    }
  })

  it("omits untrusted status text", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    try {
      logServerError("upstream.test", { status: "private details", statusCode: 600 })
      expect(log.mock.calls).toEqual([["upstream.test", {
        name: "OperationError", message: "Server operation failed",
      }]])
    } finally {
      log.mockRestore()
    }
  })
})
