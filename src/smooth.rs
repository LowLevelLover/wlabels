//! Redraws a picture with smooth edges.
//!
//! A picture with too few pixels has stair steps where a curve or a slope
//! should be. A blur would take thin lines and small letters away with them. So
//! the edges between black and white are traced as outlines, and the steps are
//! taken out of these: where an outline is a slope with steps of one pixel, it
//! becomes a straight slope. Its corners stay where they are.

use std::f32::consts::PI;

use image::GrayImage;
use image::imageops::{self, FilterType};
use zeno::{Command, Fill, Mask, Vector};

/// Darker than this is black.
const HALF: f32 = 127.5;
/// Bigger steps on paper, 1 mm, are part of the drawing.
const BIGGEST_STEP_DOTS: f32 = 12.0;
/// How far along an outline a point looks for its slope, in points.
const REACH: usize = 16;
/// The steps of a straight slope lie in a strip of this width, in pixels. They
/// are one pixel high, and the rest is for slopes that bend a little.
const STRIP: f32 = 1.2;
/// White pixels around the picture, so that every outline is closed, and
/// repeated pixels before them, so that the bends are outside the picture.
const BORDER: usize = 4;

/// How much of each dot is covered by the black parts of the picture, row after
/// row, when it is drawn `width` x `height` dots big. `lighten` changes the
/// greys before they become black and white.
pub(crate) fn smooth(
    mut picture: GrayImage,
    width: u32,
    height: u32,
    lighten: impl Fn(&mut GrayImage),
) -> Vec<u8> {
    let dots_per_pixel = width as f32 / picture.width() as f32;
    // A picture that somebody has made bigger has steps of several pixels. Each
    // step becomes one pixel again. And no pixel has to be smaller than a dot.
    let step = step_size(&picture) as f32;
    let step = if step * dots_per_pixel <= BIGGEST_STEP_DOTS {
        step
    } else {
        1.0
    };
    let shrink = step.max(1.0 / dots_per_pixel);
    if shrink > 1.0 {
        let side = |pixels: u32| ((pixels as f32 / shrink).round() as u32).max(1);
        let (across, down) = (side(picture.width()), side(picture.height()));
        picture = imageops::resize(&picture, across, down, FilterType::Triangle);
    }
    lighten(&mut picture);

    let scale = Vector::new(
        width as f32 / picture.width() as f32,
        height as f32 / picture.height() as f32,
    );
    let mut path = Vec::new();
    for outline in outlines(&picture) {
        add_curve(&mut path, &smoothed(&outline), scale);
    }
    let (coverage, _) = Mask::new(&path)
        .size(width, height)
        .style(Fill::EvenOdd)
        .render();
    coverage
}

/// How many pixels high the stair steps of the picture are, mostly. It is 1 for
/// a picture that was never made bigger: on every slope, the steps are one
/// pixel in one of the two directions.
fn step_size(picture: &GrayImage) -> usize {
    let (width, height) = (picture.width() as usize, picture.height() as usize);
    let black = |x: usize, y: usize| f32::from(picture.as_raw()[y * width + x]) < HALF;
    // How many steps there are of each length.
    let mut steps = vec![0; width.max(height) + 1];
    count_steps(width, height, black, &mut steps);
    count_steps(height, width, |x, y| black(y, x), &mut steps);

    // A quarter may be shorter by chance, such as the noise of a JPEG file.
    let quarter = steps.iter().sum::<usize>() / 4;
    let mut seen = 0;
    let size = steps.iter().position(|count| {
        seen += count;
        seen > quarter
    });
    size.unwrap_or(1)
}

/// Counts the flat edges by their length. Only an edge that goes up at one end
/// and down at the other is a stair step. The others are ends of lines and
/// sides of boxes.
fn count_steps(
    width: usize,
    height: usize,
    black: impl Fn(usize, usize) -> bool,
    steps: &mut [usize],
) {
    for y in 1..height {
        // The columns up to `x` that have an edge between this row and the last.
        let mut length = 0;
        let mut before = None;
        for x in 0..width {
            let (above, below) = (black(x, y - 1), black(x, y));
            if above != below {
                length += 1;
                continue;
            }
            if length > 0 && before.is_some_and(|before| before != above) {
                steps[length] += 1;
            }
            length = 0;
            before = Some(above);
        }
    }
}

/// The closed lines between the black and the white pixels, in pixels from the
/// top left corner of the picture. Each point lies between the centres of two
/// neighbour pixels.
fn outlines(picture: &GrayImage) -> Vec<Vec<Vector>> {
    let (inner_width, inner_height) = (picture.width() as usize, picture.height() as usize);
    let (width, height) = (inner_width + 2 * BORDER, inner_height + 2 * BORDER);
    let grey = |x: usize, y: usize| {
        if x == 0 || y == 0 || x == width - 1 || y == height - 1 {
            return 255.0;
        }
        let x = x.saturating_sub(BORDER).min(inner_width - 1);
        let y = y.saturating_sub(BORDER).min(inner_height - 1);
        f32::from(picture.as_raw()[y * inner_width + x])
    };
    let black = |x: usize, y: usize| grey(x, y) < HALF;

    // A place between two neighbours has the number of the left or upper pixel,
    // times two, and one more when the other pixel is below. `next` leads from
    // each place on an outline to the one after it.
    const NONE: u32 = u32::MAX;
    let mut next = vec![NONE; 2 * width * height];
    for y in 0..height - 1 {
        for x in 0..width - 1 {
            // Four pixels, and the four places between them, clockwise.
            let corners = [
                black(x, y),
                black(x + 1, y),
                black(x + 1, y + 1),
                black(x, y + 1),
            ];
            let pixel = y * width + x;
            let places = [
                2 * pixel,
                2 * (pixel + 1) + 1,
                2 * (pixel + width),
                2 * pixel + 1,
            ];
            for i in 0..4 {
                if corners[i] || !corners[(i + 1) % 4] {
                    continue;
                }
                // From white to black: the outline goes on where black changed
                // to white before. So black pixels that touch only at a corner
                // stay together, as in a thin slope.
                let mut from = (i + 3) % 4;
                while !corners[from] || corners[(from + 1) % 4] {
                    from = (from + 3) % 4;
                }
                next[places[i]] = places[from] as u32;
            }
        }
    }

    let point = |place: usize| {
        let (x, y) = (place / 2 % width, place / 2 / width);
        let (down, right) = (place % 2, 1 - place % 2);
        let (here, there) = (grey(x, y), grey(x + right, y + down));
        // A soft edge says more exactly where it is.
        let part = (HALF - here) / (there - here);
        // Counted from the centres of the pixels.
        let origin = 0.5 - BORDER as f32;
        Vector::new(
            origin + x as f32 + part * right as f32,
            origin + y as f32 + part * down as f32,
        )
    };
    let mut outlines = Vec::new();
    for start in 0..next.len() {
        let mut outline = Vec::new();
        let mut place = start;
        while next[place] != NONE {
            outline.push(point(place));
            place = std::mem::replace(&mut next[place], NONE) as usize;
        }
        if !outline.is_empty() {
            outlines.push(outline);
        }
    }
    outlines
}

/// The outline without its stair steps: each point goes to the middle of the
/// slope that it is on.
fn smoothed(outline: &[Vector]) -> Vec<Vector> {
    let count = outline.len();
    let mut reaches: Vec<usize> = (0..count).map(|i| slope_around(outline, i)).collect();
    // From one point to the next it changes by one at most. Else a point that
    // looks much further than its neighbours would be a dent. Twice around,
    // because the first point also follows the last one.
    for i in 1..2 * count {
        reaches[i % count] = reaches[i % count].min(reaches[(i - 1) % count] + 1);
    }
    for i in (1..2 * count).rev() {
        reaches[(i - 1) % count] = reaches[(i - 1) % count].min(reaches[i % count] + 1);
    }

    let mut points: Vec<Vector> = reaches
        .iter()
        .enumerate()
        .map(|(i, &reach)| {
            let mut sum = outline[i] * (reach + 1) as f32;
            for far in 1..=reach {
                // Near points count more, so that no step is left where the
                // reach of two neighbours is different.
                let (before, after) = both_sides(outline, i, far);
                sum = sum + (before + after) * (reach + 1 - far) as f32;
            }
            sum * (1.0 / ((reach + 1) * (reach + 1)) as f32)
        })
        .collect();
    keep_area(&mut points, crossed(outline, 1) / 2.0);
    points
}

/// The points that are `far` points before and after point `i`.
fn both_sides(outline: &[Vector], i: usize, far: usize) -> (Vector, Vector) {
    let count = outline.len();
    (
        outline[(i + count - far) % count],
        outline[(i + far) % count],
    )
}

/// How many points to both sides of point `i` lie on one straight slope with it.
fn slope_around(outline: &[Vector], i: usize) -> usize {
    let most = REACH.min((outline.len() - 1) / 2);
    let mut along = Vector::ZERO;
    for reach in 1..=most {
        let (before, after) = both_sides(outline, i, reach);
        // The straight line that fits best through all of them.
        along = along + (after - before) * reach as f32;
        if along.length() == 0.0 {
            return reach - 1;
        }
        let across = Vector::new(along.y, -along.x) * (1.0 / along.length());
        let (mut least, mut furthest) = (0.0f32, 0.0f32);
        for far in 1..=reach {
            let (before, after) = both_sides(outline, i, far);
            for point in [before, after] {
                let beside = across.dot(point - outline[i]);
                least = least.min(beside);
                furthest = furthest.max(beside);
            }
        }
        if furthest - least > STRIP {
            return reach - 1;
        }
    }
    most
}

/// Moves all points out or in by the same distance, so that the curve has the
/// area of the black pixels again. Without it a small dot would become much
/// smaller. `traced` is the area in the outline.
fn keep_area(points: &mut [Vector], traced: f32) {
    // An outline cuts the corners of the pixels. Going around once, that is half
    // a pixel in all. But a pixel that is only just black has almost no area,
    // and stays that small.
    let wanted = traced + traced.clamp(-0.5, 0.5);
    let count = points.len();
    // Each time comes much nearer. Only the smallest dots need more than one.
    for _ in 0..4 {
        let old = points.to_vec();
        let next = |i: usize| old[(i + 1) % count];
        let around: f32 = (0..count).map(|i| (next(i) - old[i]).length()).sum();
        // The area in the curve that `add_curve` draws around these points.
        let area = (10.0 * crossed(&old, 1) + crossed(&old, 2)) / 24.0;
        // Around a hole, all of it is below 0.
        let side = traced.signum();
        let missing = side * (wanted - area);
        // Moved out by `d`, a closed line gets `around * d + PI * d * d` more
        // area. A small dot is almost only the second part: without it, the dot
        // would become a big disc.
        let root = (around * around + 4.0 * PI * missing).max(0.0).sqrt();
        let out = side * (root - around) / (2.0 * PI);
        for (i, point) in points.iter_mut().enumerate() {
            let along = next(i) - old[(i + count - 1) % count];
            if along.length() > 0.0 {
                *point = *point + Vector::new(along.y, -along.x) * (out / along.length());
            }
        }
    }
}

/// The sum of the cross products of all points that are `apart` points from
/// each other. For neighbours it is twice the area in the outline, and below 0
/// if the outline runs the other way round, as around a hole.
fn crossed(points: &[Vector], apart: usize) -> f32 {
    let after = points.iter().cycle().skip(apart);
    points.iter().zip(after).map(|(a, &b)| a.cross(b)).sum()
}

/// Adds a closed curve that bends at each point instead of having a corner.
fn add_curve(path: &mut Vec<Command>, points: &[Vector], scale: Vector) {
    let at = |i: usize| {
        let point = points[i % points.len()];
        Vector::new(point.x * scale.x, point.y * scale.y)
    };
    let middle = |i: usize| (at(i) + at(i + 1)) * 0.5;
    path.push(Command::MoveTo(middle(0)));
    for i in 1..=points.len() {
        path.push(Command::QuadTo(at(i), middle(i)));
    }
    path.push(Command::Close);
}
