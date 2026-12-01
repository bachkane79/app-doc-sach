"""Normalize Windows absolute symlinks in Netlify's Linux deployment archive.
Linux builds already produce relative links; this also checks archive boundaries.
"""
from pathlib import Path
import tarfile, posixpath, os, json
archive=Path('.netlify/server/server.tgz')
replacement=archive.with_suffix('.fixed.tgz')
count=0
with tarfile.open(archive,'r:gz') as source, tarfile.open(replacement,'w:gz') as target:
    members=source.getmembers()
    names={member.name for member in members}
    for member in members:
        if member.name.startswith('data/') or posixpath.basename(member.name).startswith('.env'):
            continue
        if member.issym():
            link=member.linkname.replace('\\','/')
            if ':/' in link or link.startswith('/'):
                index=link.find('/node_modules/')
                if index<0: raise RuntimeError('Unexpected absolute symlink in server bundle')
                destination=link[index+1:]
                if destination not in names and not any(name.startswith(destination+'/') for name in names):
                    raise RuntimeError('Symlink destination is outside the server bundle')
                member.linkname=posixpath.relpath(destination,posixpath.dirname(member.name))
                member.pax_headers.pop('linkpath',None)
                count+=1
            resolved=posixpath.normpath(posixpath.join(posixpath.dirname(member.name),member.linkname))
            if resolved.startswith('../') or resolved.startswith('/'):
                raise RuntimeError('Symlink escapes the server bundle')
        target.addfile(member,source.extractfile(member) if member.isfile() else None)
os.replace(replacement,archive)
print(json.dumps({'normalized_symlinks':count,'archive_bytes':archive.stat().st_size}))
