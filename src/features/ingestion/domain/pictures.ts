/**
 * The pictures a page call finds on a page, each with the box it stands in.
 * The box is stored as the call returned it; the margin around it is added
 * when the picture is shown, so it can change without reading again.
 */

/** Whole numbers from 0 to 1000 of the page's width and height, 0,0 top-left. */
export type PictureBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** One picture of a read page, as `material_pages.pictures` stores it. */
export type PagePicture = { description: string; box: PictureBox };

const PAGE_SIZE = 1000;

/** A box that has an area and lies on the page. */
export function isValidBox({ left, top, right, bottom }: PictureBox): boolean {
  const onPage = [left, top, right, bottom].every(
    (value) => Number.isInteger(value) && value >= 0 && value <= PAGE_SIZE,
  );
  return onPage && left < right && top < bottom;
}

/**
 * The pictures of one page from a call's answer, in the answer's order: a
 * picture whose box is empty or outside the page is dropped.
 */
export function picturesOnPage(
  pictures: ReadonlyArray<PagePicture & { pageNumber: number }>,
  pageNumber: number,
): PagePicture[] {
  return pictures
    .filter((picture) => picture.pageNumber === pageNumber)
    .filter((picture) => isValidBox(picture.box))
    .map(({ description, box }) => ({ description, box }));
}
