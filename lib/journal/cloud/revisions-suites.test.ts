import { describe } from "vitest";
import { FakeRemote } from "./testing/fake-remote";

/**
 * JOURNAL-03: everything the cloud journal already promises holds on a server with revisions (0034) too. The same suites run
 * in their own files on a server without them, as Production is until the owner applies the migration.
 */
FakeRemote.revisionsByDefault = true;
describe("with revisions: cloud repository", async () => void (await import("./cloud-repository.test")));
describe("with revisions: pull, conflicts, two devices", async () => void (await import("./sync-4b.test")));
describe("with revisions: first sync", async () => void (await import("./initial-sync.test")));
describe("with revisions: screenshots", async () => void (await import("./attachments-0005.test")));
describe("with revisions: screenshots, background upload", async () => void (await import("./attachments-0005c.test")));
