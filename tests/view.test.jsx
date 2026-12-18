// @vitest-environment jsdom
import React from "react";
import { it, expect } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { Trace } from "../ui/views";
it("reveals span details", () => {
  render(
    <Trace
      trace={{
        spans: [
          {
            depth: 0,
            spanId: "abc",
            start: 2,
            duration: 4,
            service: "payment",
            code: 502,
          },
        ],
        start: 0,
        range: 10,
        ranked: [],
      }}
    />,
  );
  fireEvent.click(screen.getByText("payment"));
  expect(screen.getByText(/abc/)).toBeTruthy();
});
