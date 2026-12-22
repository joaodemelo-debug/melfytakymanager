import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Static security contract verification for firestore.rules against the blueprint invariants.
describe("firestore.rules hardening contract", () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), "firestore.rules"), "utf-8");

  it("uses rules_version 2 and starts with default-deny catch-all", () => {
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain("match /{document=**}");
    expect(rules).toContain("allow read, write: if false;");
  });

  it("covers all collections in firebase-blueprint.json", () => {
    expect(rules).toContain("match /users/{userId}");
    expect(rules).toContain("match /projects/{projectId}");
    expect(rules).toContain("match /tasks/{taskId}");
  });

  it("enforces verified users, PII isolation, and owner-scoped list queries", () => {
    expect(rules).toContain("request.auth.token.email_verified == true");
    expect(rules).toMatch(/match \/users\/\{userId\}[\s\S]*allow list: if false;/);
    expect(rules).toContain("existing().ownerId == request.auth.uid");
  });

  it("enforces strict schemas, immutability, temporal integrity, and array bounds", () => {
    expect(rules).toContain("isValidTask(incoming())");
    expect(rules).toContain("isValidProject(incoming())");
    expect(rules).toContain("isValidUserProfile(incoming())");
    expect(rules).toContain("incoming().createdAt == request.time");
    expect(rules).toContain("incoming().updatedAt == request.time");
    expect(rules).toContain("incoming().ownerId == existing().ownerId");
    expect(rules).toContain("tags.size() <= 6");
    expect(rules).toContain("subtasks.size() <= 12");
    expect(rules).toContain("ownsProjectIfSet(incoming().projectId)");
  });
});
