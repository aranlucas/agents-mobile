import { Image, Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it } from "vitest";
import { ProductResultsCard } from "@/components/product-results-tool";

Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
  configurable: true,
  value: true,
});

async function render(element: React.ReactElement) {
  let tree: ReactTestRenderer;
  await act(async () => {
    tree = create(element);
  });

  return tree!;
}

describe("native product results frontend tool", () => {
  it.each([
    [undefined, "Pickup availability unknown"],
    [true, "Pickup available"],
    [false, "Pickup unavailable"],
  ])("reports pickup fact %s truthfully", async (pickup, expected) => {
    const tree = await render(
      <ProductResultsCard args={{ products: [{ upc: "123", name: "Milk", pickup }] }} />,
    );

    const labels = tree.root.findAllByType(Text).map((node) => node.props.children);
    expect(labels).toContain(expected);

    if (pickup === undefined) expect(labels).not.toContain("Pickup available");
    await act(async () => {
      tree.unmount();
    });
  });

  it("renders product facts and a safe fallback for malformed tool arguments", async () => {
    const products = await render(
      <ProductResultsCard
        args={{
          title: "Milk matches",
          products: [
            {
              upc: "0009396651300",
              name: "Whole Milk",
              brand: "Organic Valley",
              size: "64 fl oz",
              price: 5.49,
              regularPrice: 6.49,
            },
          ],
        }}
      />,
    );

    const renderedText = products.root
      .findAllByType(Text)
      .flatMap((node) => node.props.children)
      .join(" ");

    for (const fact of ["Milk matches", "Whole Milk", "Organic Valley", "64 fl oz"])
      expect(renderedText).toContain(fact);
    expect(renderedText.replaceAll(" ", "")).toContain("$5.49");
    expect(renderedText.replaceAll(" ", "")).toContain("$6.49");
    expect(products.root.findByType(Image).props.source).toEqual({
      uri: "https://www.kroger.com/product/images/small/front/0009396651300",
    });

    const fallback = await render(<ProductResultsCard args={{ products: [] }} />);
    expect(
      fallback.root
        .findAllByType(Text)
        .some((node) => String(node.props.children).includes("Product results unavailable")),
    ).toBe(true);

    await act(async () => {
      products.unmount();
      fallback.unmount();
    });
  });
});
