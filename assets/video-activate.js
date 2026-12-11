// External video requests start only after an explicit activation.
document.querySelectorAll('a.video-activate[data-video]').forEach(link => {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const id = link.dataset.video;
    if (!/^[a-zA-Z0-9_-]{11}$/.test(id)) return;
    event.preventDefault();
    const frame = document.createElement('iframe');
    frame.title = 'Video de Carlos Romero en YouTube';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = 'https://www.youtube-nocookie.com/embed/' + id;
    if (link.nextElementSibling?.tagName === 'SMALL') link.nextElementSibling.remove();
    link.replaceWith(frame);
  });
});
