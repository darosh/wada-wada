// Whether the view is in a render: what it does in slices of wall-clock time (building, routing) is done whole instead, so that the
// frames are the same whatever the machine does meanwhile.

export const renderMode: {
  unlimited: boolean
  /** The frame rate of the video: the rate in the corner is this, since the time that a frame took is of no use in a render. */
  fps: number | undefined
} = { unlimited: false, fps: undefined }
