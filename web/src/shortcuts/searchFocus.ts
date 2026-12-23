// "/" on another page goes to Tasks with the search box focused. The wish is kept here rather
// than in the address or the history, so a reload or Back doesn't focus it again.
let wanted = false;

export const askForSearchFocus = () => {
  wanted = true;
};

/** True once, if the search box was asked for. */
export const takeSearchFocus = () => {
  const was = wanted;
  wanted = false;
  return was;
};
