// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/submit", () => ({ submitForm: vi.fn() }));
vi.mock("@vercel/blob/client", () => ({ uploadPresigned: vi.fn() }));

const { ChipGroup, SubmitProblem } = await import("./form-kit");

afterEach(cleanup);

function formValues(container: HTMLElement, name: string) {
  return new FormData(container.querySelector("form")!).getAll(name);
}

describe("ChipGroup", () => {
  it("submits every picked chip under its name", async () => {
    const { container } = render(
      <form>
        <ChipGroup label="Pattern" name="rotation" options={["A", "B", "C"]} />
      </form>,
    );
    expect(formValues(container, "rotation")).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "A" }));
    await userEvent.click(screen.getByRole("button", { name: "C" }));
    expect(formValues(container, "rotation")).toEqual(["A", "C"]);
    await userEvent.click(screen.getByRole("button", { name: "A" }));
    expect(formValues(container, "rotation")).toEqual(["C"]);
  });

  it("keeps a single pick in single mode", async () => {
    const { container } = render(
      <form>
        <ChipGroup label="How" name="meetingType" options={["Phone", "Video"]} single />
      </form>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Phone" }));
    await userEvent.click(screen.getByRole("button", { name: "Video" }));
    expect(formValues(container, "meetingType")).toEqual(["Video"]);
  });
});

describe("SubmitProblem", () => {
  it("shows nothing when idle or successful", () => {
    const { container } = render(<SubmitProblem state={{ status: "idle" }} type="contact" />);
    expect(container.innerHTML).toBe("");
  });

  it("lists field errors with the question text", () => {
    render(
      <SubmitProblem
        state={{ status: "invalid", fieldErrors: { email: "Please enter a valid email address." } }}
        type="contact"
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Email address: Please enter a valid email address.");
  });

  it("offers the phone number when saving fails", () => {
    render(<SubmitProblem state={{ status: "error" }} type="booking" />);
    const text = screen.getByRole("alert").textContent;
    expect(text).toContain("Sorry — that didn't send.");
    expect(text).toContain("07984 690625");
    expect(text).toContain("Nothing you typed has been cleared.");
  });
});
