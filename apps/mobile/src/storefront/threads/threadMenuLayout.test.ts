import type { MenuAction } from "@react-native-menu/menu";
import { describe, expect, it } from "vite-plus/test";

import { layoutThreadListRowMenuActions } from "./threadMenuLayout";

const actions = (...ids: string[]): MenuAction[] => ids.map((id) => ({ id, title: id }));
const full = {
  direct: actions("new-thread-on-branch", "copy-thread", "copy-thread-id", "settle"),
  organize: actions("arrange", "move-up", "move-down"),
  trailing: actions("unpin"),
  secondary: actions("rename", "regenerate-title", "mark-unread", "archive"),
  destructive: actions("delete"),
};

describe("Storefront thread menu layout", () => {
  it("puts Rename and Regenerate title beside the other first-level actions", () => {
    const laidOut = layoutThreadListRowMenuActions(full);
    expect(laidOut.map((action) => action.id)).toEqual([
      "new-thread-on-branch",
      "copy-thread",
      "copy-thread-id",
      "settle",
      "rename",
      "regenerate-title",
      "more",
      "delete",
    ]);
    expect(
      laidOut.find((action) => action.id === "more")?.subactions?.map((action) => action.id),
    ).toEqual(["mark-unread", "archive", "organize-menu", "unpin"]);
  });
});
