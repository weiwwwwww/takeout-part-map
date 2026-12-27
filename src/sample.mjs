// Synthetic directory entries only. There are no embedded or remote photos.
export function sampleParts() {
  const part = (suffix, names) => ({
    name: 'takeout-20260309T091500Z-' + suffix + '.zip',
    names: names.map(n => 'Takeout/Google Photos/' + n)
  });
  return [
    part('1-001', [
      'Coast/Tidepool.jpg',
      'Coast/Jetty(1).mp4',
      'Coast/Shell.heic',
      'Coast/metadata.json',
      'Coast/Lighthouse.jpg',
      'Coast/Lighthouse.jpg.json'
    ]),
    part('1-002', [
      'Coast/Tidepool.jpg.supplemental-metadata.json',
      'Lanterns/Night.webp',
      'Lanterns/Night.webp.json',
      'Lanterns/Night.webp.supplemental-metadata.json',
      'Lanterns/Steps.mov.supplemental-metadata.json'
    ]),
    part('1-004', [
      'Coast/Jetty.mp4.supplemental-meta(1).json',
      'Lanterns/青石路.jpg',
      'Lanterns/青石路.jpg.json'
    ]),
    part('2-001', [
      'Coast/Tidepool.jpg',
      'Coast/Tidepool.jpg.supplemental-metadata.json'
    ])
  ];
}
