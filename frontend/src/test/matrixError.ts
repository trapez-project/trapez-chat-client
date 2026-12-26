/**
 * An error shaped like the one matrix-js-sdk throws when the server answers
 * with an error: the developer-facing message, the code, the status, and the
 * server's own body. For tests that need to see what a person is shown.
 */
export function matrixError(errcode: string, error = 'Server said no', httpStatus = 403): Error {
  return Object.assign(
    new Error(`MatrixError: [${httpStatus}] ${error} (https://matrix.example.org/_matrix/client/v3/x)`),
    { name: errcode, errcode, httpStatus, data: { errcode, error } },
  )
}
