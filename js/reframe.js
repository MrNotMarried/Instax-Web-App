// Centre in source coordinates, zoom relative to the smallest crop filling the window.
export function cropBox(source, aspect, pose = {}) {
  const z = Math.max(1, Math.min(5, pose.z || 1));
  const w = Math.min(source.w, source.h * aspect) / z;
  const h = w / aspect;
  const start = (size, span, center = .5) => Math.max(0, Math.min(size-span, size*center-span/2));
  return { x:source.x+start(source.w,w,pose.x), y:source.y+start(source.h,h,pose.y), w,h };
}

export function whole(image) {
  return {x:0,y:0,w:image.naturalWidth || image.width,h:image.naturalHeight || image.height};
}

export function editCrop(image, aspect, initial, source = whole(image)) {
  const dialog = document.getElementById('cropDialog');
  const canvas = dialog.querySelector('canvas'), slider = dialog.querySelector('input');
  const c = canvas.getContext('2d');
  canvas.width = Math.round(900*Math.min(1,aspect));
  canvas.height = Math.round(canvas.width/aspect);
  const points = new Map();
  let pose = {...initial}, result;
  function paint() {
    const b = cropBox(source,aspect,pose);
    pose = {x:(b.x-source.x+b.w/2)/source.w, y:(b.y-source.y+b.h/2)/source.h, z:pose.z || 1};
    c.clearRect(0,0,canvas.width,canvas.height);
    c.drawImage(image,b.x,b.y,b.w,b.h,0,0,canvas.width,canvas.height);
    slider.value = pose.z;
    dialog.querySelector('output').textContent = pose.z.toFixed(1)+'×';
  }
  function zoom(z) { pose.z = Math.min(5,Math.max(1,z)); paint(); }
  function move(dx,dy) {
    const b = cropBox(source,aspect,pose);
    pose.x -= dx*b.w/source.w;
    pose.y -= dy*b.h/source.h;
    paint();
  }
  const dist = () => {
    const [a,b] = points.values();
    return Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
  };
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId,e);
  };
  canvas.onpointermove = e => {
    const prev = points.get(e.pointerId);
    if (!prev) return;
    const before = points.size === 2 && dist();
    points.set(e.pointerId,e);
    if (before) zoom(pose.z*dist()/before);
    else move((e.clientX-prev.clientX)/canvas.clientWidth,(e.clientY-prev.clientY)/canvas.clientHeight);
  };
  canvas.onlostpointercapture = e => points.delete(e.pointerId);
  canvas.onwheel = e => { e.preventDefault(); zoom(pose.z*Math.exp(-e.deltaY*.002)); };
  canvas.onkeydown = e => {
    const delta = {ArrowLeft:[-.05,0],ArrowRight:[.05,0],ArrowUp:[0,-.05],ArrowDown:[0,.05]}[e.key];
    if (delta) { e.preventDefault(); move(...delta); }
  };
  slider.oninput = () => zoom(slider.valueAsNumber);
  dialog.querySelector('#cropReset').onclick = () => { pose = {}; paint(); };
  dialog.querySelector('#cropApply').onclick = () => { result = pose; dialog.close(); };
  dialog.querySelector('#cropCancel').onclick = () => dialog.close();
  paint();
  dialog.showModal();
  return new Promise(resolve => {
    dialog.onclose = () => {
      // Release the source and gesture handlers, including on native dismissal.
      canvas.onpointerdown = canvas.onpointermove = canvas.onlostpointercapture = null;
      canvas.onwheel = canvas.onkeydown = slider.oninput = dialog.onclose = null;
      for (const button of dialog.querySelectorAll('button')) button.onclick = null;
      canvas.width = 1;
      resolve(result);
    };
  });
}
