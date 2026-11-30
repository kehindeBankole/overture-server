export interface PhotoDto {
  id: string;
  /** Signed link, valid for 1 hour. Refetch GET /me rather than storing it. */
  url: string;
  /** 0 is the main photo. */
  position: number;
  width: number;
  height: number;
}

export interface PhotosDto {
  photos: PhotoDto[];
}
