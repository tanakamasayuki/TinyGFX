#!/usr/bin/env python3
"""Leave TinyGFXBuilder out of the release branch and its zip.

release.yml runs this on the release branch only. pages.yml publishes web/ from
`main`; someone who installs the library has no use for it. The user guide,
docs/BUILDER*.md, stays.
"""

import subprocess

subprocess.run(["git", "rm", "-r", "--quiet", "--ignore-unmatch", "web"], check=True)
