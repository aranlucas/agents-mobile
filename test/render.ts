import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { onTestFinished } from "vitest";

/** Mounts inside act and unmounts when the current test finishes, even if it fails. */
export async function render(element: ReactElement): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(element);
  });
  onTestFinished(() =>
    act(async () => {
      tree.unmount();
    }),
  );

  return tree;
}
