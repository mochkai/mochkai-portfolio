import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectDemo } from "./ProjectDemo";

/** A stand-in demo component. */
function FakeDemo() {
  return <p>Fake demo body</p>;
}

const registry = new Map([["fake-demo", FakeDemo]]);

describe("ProjectDemo", () => {
  it("renders nothing when the key is not registered", () => {
    const { container } = render(
      <ProjectDemo slug="p" demo={{ key: "missing", kind: "rebuild" }} registry={registry} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing with the default, empty registry", () => {
    const { container } = render(
      <ProjectDemo slug="p" demo={{ key: "fake-demo", kind: "rebuild" }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("never resolves a built-in object key such as constructor", () => {
    const { container } = render(
      <ProjectDemo slug="p" demo={{ key: "constructor", kind: "rebuild" }} registry={registry} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["rebuild", "Rebuild with made-up data"],
    ["simulation", "Simulation with made-up data"],
  ] as const)("labels a %s as made-up data around the component", (kind, label) => {
    render(
      <ProjectDemo
        slug="p"
        demo={{ key: "fake-demo", kind, caption: "It replays a sample day." }}
        registry={registry}
      />,
    );
    expect(screen.getByRole("region", { name: "Demo" })).toBeInTheDocument();
    const group = screen.getByRole("group", { name: label });
    expect(group).toHaveAccessibleDescription(/made up; it is not the production system\./);
    expect(group).toHaveAccessibleDescription(/It replays a sample day\.$/);
    expect(group).toContainElement(screen.getByText("Fake demo body"));
  });
});
