# Solar System Model

An interactive 3D model of the solar system that runs in the browser. These are the words the interface, the code and the docs use for its main ideas.

## Scale

**True Scale**:
The scale where body sizes and distances keep their real proportions.
_Avoid_: Real scale, realistic mode

**Compressed Scale**:
The scale where directions are real, but sizes and distances are squeezed so that everything fits on the screen.
_Avoid_: View mode, stylised mode, normal mode

## Camera states

**Focus**:
The camera state where the view orbits one chosen body.
_Avoid_: Orbit mode, locked mode

**Free Roam**:
The camera state where the visitor flies through space, with no body chosen.
_Avoid_: FPS mode, fly mode

**Free Look**:
The camera state where no body is chosen and the visitor looks around from where the camera stopped.
_Avoid_: Free camera, free-camera mode, detached mode
