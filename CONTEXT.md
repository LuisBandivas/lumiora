# Photo creation context

Language for the browser photo-creation journey.

## Language

**Capture clip**:
A three-second video paired with a camera photo in one image slot. It records the countdown immediately before that photo is taken.

**Composition clip**:
One playable video of the complete chosen template, with its image slots arranged together. Camera-filled slots use their capture clips; uploaded or photo-only slots show still images.

**Auth session**:
The optional Supabase identity session for sign-in. It is separate from the temporary photo session, and it does not store or upload photos.

**Sample composition**:
A fixed illustrative photo arrangement shown to preview Ephemora's templates. It is separate from a person's temporary photo session and is not their personal content.

**Gallery**:
An account owner's folder-style history of creations they explicitly chose to save online. It is private unless the owner shares an image or gallery.

**Saved creation**:
A finished photo composition the person opted to keep in their online gallery. Its first online representation is a PNG and thumbnail; it is distinct from an uploaded template or sticker used while customizing.

**Gallery folder**:
A collection the account owner creates and names to organize saved creations. A creation belongs to at most one folder; All creations shows every creation.

**Custom asset**:
A background image or sticker uploaded by a person for use on the Customize screen. It is distinct from a finished creation in the gallery or a template's slot layout.
