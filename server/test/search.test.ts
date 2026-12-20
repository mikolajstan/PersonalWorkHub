import { describe, expect, it } from "vitest";
import { searchTerms } from "../src/lib/search";

describe("search terms", () => {
  it("splits a search into words", () => {
    expect(searchTerms("  garett   waiting ")).toEqual([{ text: "garett" }, { text: "waiting" }]);
  });

  it("reads a number as a task number too", () => {
    expect(searchTerms("#42 7")).toEqual([
      { text: "#42", id: 42 },
      { text: "7", id: 7 },
    ]);
  });

  it("reads dates written with dots", () => {
    expect(searchTerms("15.12")).toEqual([{ text: "15.12", date: "-12-15" }]);
    expect(searchTerms("5.1.2027")).toEqual([{ text: "5.1.2027", date: "2027-01-05" }]);
    expect(searchTerms("31.13")).toEqual([{ text: "31.13" }]);
  });

  it("reads dates written as the app shows them", () => {
    expect(searchTerms("15 Dec seo")).toEqual([
      { text: "15 Dec", date: "-12-15" },
      { text: "seo" },
    ]);
    expect(searchTerms("3 january 2027")).toEqual([{ text: "3 january 2027", date: "2027-01-03" }]);
    // Not a month: two words.
    expect(searchTerms("3 apples")).toEqual([{ text: "3", id: 3 }, { text: "apples" }]);
  });
});
