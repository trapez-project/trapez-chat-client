### Fixed

- Starting a call no longer opens the camera. To name the cameras in the picker, the client had them listed in a way that opened one for a moment. Safari therefore asked for the camera at the start of every call, a voice call included. Chrome, where the camera had never been allowed, asked for it and lit the camera's lamp. The cameras are now listed without asking for anything.
